import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import {
  checkLoginRateLimit,
  clearLoginRateLimit,
  createSessionToken,
  hashPasscode,
  isValidEmail,
  isValidTimeHHMM,
  isValidWhatsAppPhoneOrId,
  revokeSessionToken,
  sanitizeText,
  timingSafeStringEqual,
  verifyMetaWebhookSignature,
  verifyPasscodeHash,
  verifySessionToken,
  type SessionPayload,
} from './server/security.ts';
import {
  addActivity,
  computeNextRunAt,
  createSampleSeed,
  isValidTimezone,
  loadDb,
  recomputeChatCounters,
  saveDb,
  syncApprovedMessagesSchedule,
} from './server/store.ts';
import {
  buildConnectionSnapshot,
  dispatchWhatsAppCloudMessage,
  getWhatsAppEnvConfig,
  isLiveApiConfigured,
  verifyWhatsAppBusinessAccount,
} from './server/whatsapp.ts';
import type { DashboardResponse, IncomingMessage, SourceChat } from './src/types/was.ts';

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
  authUser?: SessionPayload;
}

const PORT = Number.parseInt(process.env.PORT || '3000', 10);
const isProduction = process.env.NODE_ENV === 'production';

const app = express();
app.set('trust proxy', true);

app.use(
  express.json({
    limit: '1mb',
    verify: (req, _res, buf) => {
      (req as RawBodyRequest).rawBody = Buffer.from(buf);
    },
  })
);

// Helper: Extract env-configured admin credentials (always overrides claimed fallback)
function getEnvAdminConfig(): { email: string; passcode: string } | null {
  const passcode = process.env.WAS_ADMIN_PASSCODE?.trim();
  if (!passcode) return null;
  const email = process.env.WAS_ADMIN_EMAIL?.trim().toLowerCase() || 'admin@was.local';
  return { email, passcode };
}

function getBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice('Bearer '.length).trim() || null;
}

function requireAuth(req: RawBodyRequest, res: Response, next: NextFunction): void {
  const token = getBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  req.authUser = payload;
  next();
}

function maskEmailHint(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return 'Configured';
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}•••@${domain}`;
}

// ---------- AUTH ROUTES ----------

app.get('/api/auth/status', (_req, res) => {
  const envAdmin = getEnvAdminConfig();
  const db = loadDb();
  const hasClaimed = Boolean(db.adminCredential);

  res.json({
    configured: Boolean(envAdmin || hasClaimed),
    needsSetup: !envAdmin && !hasClaimed,
    envPasscodeActive: Boolean(envAdmin),
    emailHint: envAdmin
      ? maskEmailHint(envAdmin.email)
      : db.adminCredential
        ? maskEmailHint(db.adminCredential.email)
        : null,
  });
});

app.post('/api/auth/setup', (req, res) => {
  const envAdmin = getEnvAdminConfig();
  const db = loadDb();

  if (envAdmin) {
    res.status(409).json({
      error: 'Admin passcode is managed via server environment variables. Use the Sign In tab.',
    });
    return;
  }
  if (db.adminCredential) {
    res.status(409).json({
      error: 'Workspace admin account has already been claimed. Please sign in.',
    });
    return;
  }

  const email = sanitizeText(req.body?.email, 160).toLowerCase();
  const name = sanitizeText(req.body?.name, 80) || 'Workspace Admin';
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';

  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid work email address.' });
    return;
  }
  if (passcode.length < 8 || passcode.length > 128) {
    res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
    return;
  }

  const { salt, hash } = hashPasscode(passcode);
  db.adminCredential = {
    email,
    name,
    salt,
    hash,
    claimedAt: new Date().toISOString(),
  };
  addActivity(db, {
    kind: 'auth',
    title: 'Admin workspace claimed',
    detail: `Primary admin access configured for ${maskEmailHint(email)}.`,
    tone: 'success',
  });
  saveDb(db);

  const token = createSessionToken(email, name);
  res.status(201).json({
    token,
    user: { email, name, role: 'Admin' },
  });
});

app.post('/api/auth/login', (req, res) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const rate = checkLoginRateLimit(clientIp);
  if (!rate.allowed) {
    res.status(429).json({
      error: `Too many sign-in attempts. Please wait ${rate.retryAfterSec} seconds and try again.`,
    });
    return;
  }

  const email = sanitizeText(req.body?.email, 160).toLowerCase();
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';

  if (!email || !passcode) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const envAdmin = getEnvAdminConfig();
  if (envAdmin) {
    const emailMatches = timingSafeStringEqual(email, envAdmin.email);
    const passMatches = timingSafeStringEqual(passcode, envAdmin.passcode);
    if (!emailMatches || !passMatches) {
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }
    clearLoginRateLimit(clientIp);
    const token = createSessionToken(envAdmin.email, 'Workspace Admin');
    res.json({
      token,
      user: { email: envAdmin.email, name: 'Workspace Admin', role: 'Admin' },
    });
    return;
  }

  const db = loadDb();
  if (!db.adminCredential) {
    res.status(400).json({
      error: 'No admin account has been configured yet. Complete first-run setup first.',
    });
    return;
  }

  const emailMatches = timingSafeStringEqual(email, db.adminCredential.email);
  const passMatches = verifyPasscodeHash(
    passcode,
    db.adminCredential.salt,
    db.adminCredential.hash
  );

  if (!emailMatches || !passMatches) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  clearLoginRateLimit(clientIp);
  const token = createSessionToken(db.adminCredential.email, db.adminCredential.name);
  res.json({
    token,
    user: {
      email: db.adminCredential.email,
      name: db.adminCredential.name,
      role: 'Admin',
    },
  });
});

app.post('/api/auth/logout', (req, res) => {
  const token = getBearerToken(req);
  if (token) {
    revokeSessionToken(token);
  }
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: RawBodyRequest, res) => {
  res.json({
    authenticated: true,
    user: {
      email: req.authUser!.sub,
      name: req.authUser!.name,
      role: req.authUser!.role,
    },
  });
});

// ---------- META WHATSAPP BUSINESS CLOUD API WEBHOOKS ----------

app.get('/api/webhook/whatsapp', (req, res) => {
  const cfg = getWhatsAppEnvConfig();
  const mode = typeof req.query['hub.mode'] === 'string' ? req.query['hub.mode'] : '';
  const token = typeof req.query['hub.verify_token'] === 'string' ? req.query['hub.verify_token'] : '';
  const challenge = typeof req.query['hub.challenge'] === 'string' ? req.query['hub.challenge'] : '';

  if (!cfg.webhookVerifyToken) {
    res.status(503).send('WHATSAPP_WEBHOOK_VERIFY_TOKEN is not configured on the server.');
    return;
  }

  if (mode === 'subscribe' && timingSafeStringEqual(token, cfg.webhookVerifyToken)) {
    res.status(200).type('text/plain').send(challenge);
    return;
  }

  res.status(403).send('Webhook verification failed.');
});

app.post('/api/webhook/whatsapp', (req: RawBodyRequest, res) => {
  const cfg = getWhatsAppEnvConfig();
  if (!cfg.appSecret) {
    res.status(503).json({
      error: 'WHATSAPP_APP_SECRET is not configured. Signed webhook ingestion is disabled until configured.',
    });
    return;
  }

  const sig = req.headers['x-hub-signature-256'];
  const sigHeader = typeof sig === 'string' ? sig : undefined;
  if (!verifyMetaWebhookSignature(req.rawBody, sigHeader, cfg.appSecret)) {
    res.status(401).json({ error: 'Invalid X-Hub-Signature-256 header.' });
    return;
  }

  const body = req.body as {
    object?: string;
    entry?: Array<{
      changes?: Array<{
        value?: {
          contacts?: Array<{ wa_id?: string; profile?: { name?: string } }>;
          messages?: Array<{
            id?: string;
            from?: string;
            timestamp?: string;
            type?: string;
            text?: { body?: string };
          }>;
        };
      }>;
    }>;
  };

  if (body?.object !== 'whatsapp_business_account') {
    res.status(200).json({ ignored: true });
    return;
  }

  const db = loadDb();
  let inserted = 0;
  let skippedDuplicates = 0;
  let ignoredDisabledChats = 0;

  for (const entry of body.entry || []) {
    for (const change of entry.changes || []) {
      const value = change.value;
      const contacts = value?.contacts || [];
      for (const msg of value?.messages || []) {
        const externalId = sanitizeText(msg.id, 180);
        const fromRaw = sanitizeText(msg.from, 40);
        if (!externalId || !fromRaw) continue;

        if (db.processedExternalIds.includes(externalId)) {
          skippedDuplicates += 1;
          db.duplicatesPrevented += 1;
          continue;
        }

        const normalizedFrom = fromRaw.replace(/[^\d]/g, '');
        const matchedChat = db.sourceChats.find(
          (c) => c.phoneOrId.replace(/[^\d]/g, '') === normalizedFrom
        );

        if (matchedChat && !matchedChat.enabled) {
          ignoredDisabledChats += 1;
          continue;
        }

        if (!matchedChat) {
          // Only ingest messages from explicitly authorized source chats
          ignoredDisabledChats += 1;
          continue;
        }

        const contact = contacts.find((c) => c.wa_id === fromRaw);
        const textBody =
          msg.type === 'text'
            ? sanitizeText(msg.text?.body, 4096)
            : `[${sanitizeText(msg.type, 32) || 'media'} message received via WhatsApp Business Cloud API]`;

        const receivedIso = msg.timestamp
          ? new Date(Number.parseInt(msg.timestamp, 10) * 1000).toISOString()
          : new Date().toISOString();

        const record: IncomingMessage = {
          id: `msg_${crypto.randomUUID().slice(0, 10)}`,
          externalMessageId: externalId,
          sourceChatId: matchedChat.id,
          sourceChatName: matchedChat.name,
          senderName: sanitizeText(contact?.profile?.name, 100) || matchedChat.name,
          senderPhone: fromRaw.startsWith('+') ? fromRaw : `+${fromRaw}`,
          content: textBody || '(Empty message)',
          messageType: msg.type === 'image' || msg.type === 'document' ? msg.type : 'text',
          receivedAt: receivedIso,
          approvalStatus: 'pending',
          reviewedAt: null,
          reviewedBy: null,
          reviewNote: null,
          scheduledFor: null,
          deliveryStatus: 'awaiting_review',
          sentAt: null,
          metaMessageId: null,
          errorMessage: null,
          source: 'webhook',
        };

        db.messages.unshift(record);
        db.processedExternalIds.push(externalId);
        inserted += 1;
      }
    }
  }

  if (inserted > 0 || skippedDuplicates > 0) {
    recomputeChatCounters(db);
    if (inserted > 0) {
      addActivity(db, {
        kind: 'message',
        title: `${inserted} incoming WhatsApp message${inserted === 1 ? '' : 's'} received`,
        detail:
          skippedDuplicates > 0
            ? `Queued for manual review · ${skippedDuplicates} duplicate(s) blocked.`
            : 'Queued for manual review via verified webhook.',
        tone: 'success',
      });
    } else if (skippedDuplicates > 0) {
      addActivity(db, {
        kind: 'duplicate',
        title: `Blocked ${skippedDuplicates} duplicate webhook message${skippedDuplicates === 1 ? '' : 's'}`,
        detail: 'Matched existing Meta message ID registry.',
        tone: 'warning',
      });
    }
    saveDb(db);
  }

  res.status(200).json({ inserted, skippedDuplicates, ignoredDisabledChats });
});

// ---------- SCHEDULER EXECUTION ENGINE ----------

let isDispatching = false;

async function runScheduledBatch(trigger: 'scheduler' | 'manual'): Promise<{
  processed: number;
  sent: number;
  failed: number;
  blocked: number;
  summary: string;
}> {
  if (isDispatching) {
    return {
      processed: 0,
      sent: 0,
      failed: 0,
      blocked: 0,
      summary: 'A dispatch batch is already in progress.',
    };
  }

  isDispatching = true;
  try {
    const db = loadDb();
    const eligible = db.messages.filter(
      (m) => m.approvalStatus === 'approved' && m.deliveryStatus === 'queued'
    );

    const nowIso = new Date().toISOString();
    const nextRunAt = computeNextRunAt(db.schedule.sendTime, db.schedule.timezone);
    db.schedule.lastRunAt = nowIso;
    db.schedule.nextRunAt = nextRunAt;
    db.schedule.updatedAt = nowIso;

    if (eligible.length === 0) {
      const summary =
        trigger === 'manual'
          ? 'No approved messages waiting in the sending queue.'
          : 'Scheduled window ran with 0 approved messages queued.';
      db.schedule.lastRunSummary = summary;
      addActivity(db, {
        kind: 'schedule',
        title: 'Schedule window checked',
        detail: summary,
        tone: 'neutral',
      });
      saveDb(db);
      return { processed: 0, sent: 0, failed: 0, blocked: 0, summary };
    }

    const liveReady = isLiveApiConfigured() && !db.connectionState.manuallyDisconnected;
    const hasDestination = Boolean(db.destination.recipientId.trim());

    let sent = 0;
    let failed = 0;
    let blocked = 0;

    for (const msg of eligible) {
      if (!liveReady) {
        msg.deliveryStatus = 'blocked_unconfigured';
        msg.errorMessage =
          'Not delivered: Live WhatsApp Business Cloud API credentials are missing or disconnected. Configure backend environment variables to send real messages.';
        blocked += 1;
        continue;
      }

      if (!hasDestination) {
        msg.deliveryStatus = 'failed';
        msg.errorMessage =
          'Not delivered: No official destination WhatsApp group or verified business recipient number is configured.';
        failed += 1;
        continue;
      }

      msg.deliveryStatus = 'sending';
      const formattedBody = `[${msg.sourceChatName}] ${msg.senderName}: ${msg.content}`;
      const result = await dispatchWhatsAppCloudMessage({
        destinationType: db.destination.type,
        destinationId: db.destination.recipientId,
        body: formattedBody,
      });

      if (result.ok && result.metaMessageId) {
        msg.deliveryStatus = 'sent';
        msg.sentAt = new Date().toISOString();
        msg.metaMessageId = result.metaMessageId;
        msg.errorMessage = null;
        sent += 1;
      } else if (result.blockedUnconfigured) {
        msg.deliveryStatus = 'blocked_unconfigured';
        msg.errorMessage = result.error || 'WhatsApp Business Cloud API is not configured.';
        blocked += 1;
      } else {
        msg.deliveryStatus = 'failed';
        msg.errorMessage = result.error || 'Meta WhatsApp API rejected the message.';
        failed += 1;
      }
    }

    syncApprovedMessagesSchedule(db);
    recomputeChatCounters(db);

    const summary = `Processed ${eligible.length} approved message(s): ${sent} delivered, ${failed} failed, ${blocked} blocked (API not configured).`;
    db.schedule.lastRunSummary = summary;
    addActivity(db, {
      kind: 'delivery',
      title: trigger === 'manual' ? 'Manual queue run completed' : 'Scheduled batch executed',
      detail: summary,
      tone: sent > 0 && failed === 0 && blocked === 0 ? 'success' : blocked > 0 || failed > 0 ? 'warning' : 'neutral',
    });
    saveDb(db);

    return { processed: eligible.length, sent, failed, blocked, summary };
  } finally {
    isDispatching = false;
  }
}

setInterval(() => {
  const db = loadDb();
  if (!db.schedule.isActive || !db.schedule.nextRunAt) return;
  const dueTime = new Date(db.schedule.nextRunAt).getTime();
  if (Number.isFinite(dueTime) && Date.now() >= dueTime) {
    void runScheduledBatch('scheduler');
  }
}, 15000);

// ---------- PROTECTED API ROUTES ----------

app.get('/api/dashboard', requireAuth, (_req, res) => {
  const db = loadDb();
  const connection = buildConnectionSnapshot(db.connectionState);

  const waitingApproval = db.messages.filter((m) => m.approvalStatus === 'pending').length;
  const messagesScheduled = db.messages.filter(
    (m) => m.approvalStatus === 'approved' && m.deliveryStatus === 'queued'
  ).length;
  const messagesSent = db.messages.filter((m) => m.deliveryStatus === 'sent').length;
  const messagesFailed = db.messages.filter(
    (m) => m.deliveryStatus === 'failed' || m.deliveryStatus === 'blocked_unconfigured'
  ).length;
  const rejectedCount = db.messages.filter((m) => m.approvalStatus === 'rejected').length;

  // Build 7-day flow series
  const dailyFlow: DashboardResponse['dailyFlow'] = [];
  const today = new Date();
  for (let i = 6; i >= 0; i -= 1) {
    const day = new Date(today);
    day.setUTCHours(0, 0, 0, 0);
    day.setUTCDate(day.getUTCDate() - i);
    const key = day.toISOString().slice(0, 10);
    const label = day.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

    const dayMsgs = db.messages.filter((m) => m.receivedAt.slice(0, 10) === key);
    dailyFlow.push({
      date: key,
      label,
      received: dayMsgs.length,
      approved: dayMsgs.filter((m) => m.approvalStatus === 'approved').length,
      rejected: dayMsgs.filter((m) => m.approvalStatus === 'rejected').length,
      sent: dayMsgs.filter((m) => m.deliveryStatus === 'sent').length,
    });
  }

  const response: DashboardResponse = {
    metrics: {
      totalConnectedChats: db.sourceChats.filter((c) => c.enabled).length,
      totalSourceChats: db.sourceChats.length,
      messagesReceived: db.messages.length,
      waitingApproval,
      messagesScheduled,
      messagesSent,
      messagesFailed,
      duplicatesPrevented: db.duplicatesPrevented,
    },
    connection,
    destination: db.destination,
    schedule: db.schedule,
    recentActivity: db.activity.slice(0, 10),
    dailyFlow,
    queueBreakdown: [
      { name: 'Pending Review', count: waitingApproval, fill: '#d97706' },
      { name: 'Scheduled', count: messagesScheduled, fill: '#128c7e' },
      { name: 'Delivered', count: messagesSent, fill: '#16a34a' },
      { name: 'Rejected', count: rejectedCount, fill: '#64748b' },
      { name: 'Failed / Blocked', count: messagesFailed, fill: '#dc2626' },
    ],
    hasSampleData:
      db.messages.some((m) => m.source === 'sample') || db.sourceChats.some((c) => c.isSample),
  };

  res.json(response);
});

// Connection
app.get('/api/connection', requireAuth, (_req, res) => {
  const db = loadDb();
  res.json(buildConnectionSnapshot(db.connectionState));
});

app.post('/api/connection/verify', requireAuth, async (_req, res) => {
  const db = loadDb();
  const result = await verifyWhatsAppBusinessAccount();
  const checkedAt = new Date().toISOString();

  db.connectionState.lastVerifiedAt = checkedAt;
  db.connectionState.manuallyDisconnected = false;

  if (result.ok && result.account) {
    db.connectionState.verifiedAccount = result.account;
    db.connectionState.lastError = null;
    addActivity(db, {
      kind: 'connection',
      title: 'WhatsApp Business account verified',
      detail: `${result.account.verifiedName || 'Business Account'} · ${result.account.displayPhoneNumber || 'Verified Phone'}`,
      tone: 'success',
    });
  } else {
    db.connectionState.verifiedAccount = null;
    db.connectionState.lastError = result.error || 'Verification failed.';
    addActivity(db, {
      kind: 'connection',
      title: 'WhatsApp connection check failed',
      detail: db.connectionState.lastError,
      tone: 'danger',
    });
  }

  saveDb(db);
  res.json(buildConnectionSnapshot(db.connectionState));
});

app.post('/api/connection/disconnect', requireAuth, (_req, res) => {
  const db = loadDb();
  db.connectionState.manuallyDisconnected = true;
  db.connectionState.verifiedAccount = null;
  db.connectionState.lastError = null;
  db.schedule.isActive = false;
  db.destination.connectionStatus = db.destination.recipientId ? 'format_valid_unverified' : 'not_configured';
  addActivity(db, {
    kind: 'connection',
    title: 'WhatsApp Business session disconnected',
    detail: 'Scheduler paused. Remove backend secrets to revoke API access permanently.',
    tone: 'warning',
  });
  saveDb(db);
  res.json(buildConnectionSnapshot(db.connectionState));
});

// Source Chats
app.get('/api/chats', requireAuth, (_req, res) => {
  const db = loadDb();
  recomputeChatCounters(db);
  res.json({ chats: db.sourceChats });
});

app.post('/api/chats', requireAuth, (req, res) => {
  const name = sanitizeText(req.body?.name, 80);
  const phoneOrId = sanitizeText(req.body?.phoneOrId, 60);
  const category = sanitizeText(req.body?.category, 40) || 'Operations';

  if (!name || name.length < 2) {
    res.status(400).json({ error: 'Conversation name must be at least 2 characters.' });
    return;
  }
  if (!isValidWhatsAppPhoneOrId(phoneOrId)) {
    res.status(400).json({ error: 'Enter a valid international phone number or official Business chat ID.' });
    return;
  }

  const db = loadDb();
  const normalizedIncoming = phoneOrId.replace(/[^\d]/g, '') || phoneOrId.toLowerCase();
  const exists = db.sourceChats.some(
    (c) => (c.phoneOrId.replace(/[^\d]/g, '') || c.phoneOrId.toLowerCase()) === normalizedIncoming
  );
  if (exists) {
    res.status(409).json({ error: 'A source conversation with this phone number or ID already exists.' });
    return;
  }

  const chat: SourceChat = {
    id: `chat_${crypto.randomUUID().slice(0, 8)}`,
    name,
    phoneOrId,
    category,
    enabled: true,
    isSample: false,
    eligibilityStatus: isLiveApiConfigured() ? 'eligible_business' : 'opt_in_verified',
    lastMessageAt: null,
    unreadPendingCount: 0,
    totalReceivedCount: 0,
    createdAt: new Date().toISOString(),
  };

  db.sourceChats.unshift(chat);
  addActivity(db, {
    kind: 'chat',
    title: 'Eligible source chat added',
    detail: `${name} (${phoneOrId}) enabled for incoming webhook review.`,
    tone: 'success',
  });
  saveDb(db);
  res.status(201).json({ chat });
});

app.patch('/api/chats/:id', requireAuth, (req, res) => {
  const id = sanitizeText(req.params.id, 64);
  const db = loadDb();
  const chat = db.sourceChats.find((c) => c.id === id);
  if (!chat) {
    res.status(404).json({ error: 'Source chat not found.' });
    return;
  }

  if (typeof req.body?.enabled === 'boolean') {
    chat.enabled = req.body.enabled;
  }
  if (typeof req.body?.category === 'string') {
    chat.category = sanitizeText(req.body.category, 40) || chat.category;
  }
  addActivity(db, {
    kind: 'chat',
    title: `${chat.name} ${chat.enabled ? 'enabled' : 'disabled'}`,
    detail: chat.enabled
      ? 'Incoming messages from this source will enter review.'
      : 'Incoming messages from this source are currently ignored.',
    tone: 'neutral',
  });
  saveDb(db);
  res.json({ chat });
});

app.post('/api/chats/bulk-toggle', requireAuth, (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter((x: unknown) => typeof x === 'string') : [];
  const enabled = Boolean(req.body?.enabled);

  if (ids.length === 0) {
    res.status(400).json({ error: 'Select at least one source chat.' });
    return;
  }

  const db = loadDb();
  let updated = 0;
  for (const chat of db.sourceChats) {
    if (ids.includes(chat.id)) {
      chat.enabled = enabled;
      updated += 1;
    }
  }
  if (updated > 0) {
    addActivity(db, {
      kind: 'chat',
      title: `Updated ${updated} source chat${updated === 1 ? '' : 's'}`,
      detail: enabled ? 'Selected chats enabled.' : 'Selected chats disabled.',
      tone: 'neutral',
    });
    saveDb(db);
  }
  res.json({ updated, chats: db.sourceChats });
});

app.delete('/api/chats/:id', requireAuth, (req, res) => {
  const id = sanitizeText(req.params.id, 64);
  const db = loadDb();
  const idx = db.sourceChats.findIndex((c) => c.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Source chat not found.' });
    return;
  }
  const [removed] = db.sourceChats.splice(idx, 1);
  addActivity(db, {
    kind: 'chat',
    title: 'Source chat removed',
    detail: `${removed.name} removed from active monitoring list.`,
    tone: 'neutral',
  });
  saveDb(db);
  res.json({ ok: true });
});

// Messages & Review
app.get('/api/messages', requireAuth, (req, res) => {
  const db = loadDb();
  const status = sanitizeText(req.query.status, 24) || 'all';
  const chatId = sanitizeText(req.query.chatId, 64);
  const search = sanitizeText(req.query.search, 120).toLowerCase();

  let list = [...db.messages].sort(
    (a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime()
  );

  if (status !== 'all' && ['pending', 'approved', 'rejected'].includes(status)) {
    list = list.filter((m) => m.approvalStatus === status);
  }
  if (chatId && chatId !== 'all') {
    list = list.filter((m) => m.sourceChatId === chatId);
  }
  if (search) {
    list = list.filter(
      (m) =>
        m.content.toLowerCase().includes(search) ||
        m.senderName.toLowerCase().includes(search) ||
        m.sourceChatName.toLowerCase().includes(search)
    );
  }

  res.json({ messages: list });
});

app.post('/api/messages/:id/review', requireAuth, (req: RawBodyRequest, res) => {
  const id = sanitizeText(req.params.id, 64);
  const action = req.body?.action;
  const note = sanitizeText(req.body?.note, 300) || null;

  if (action !== 'approve' && action !== 'reject') {
    res.status(400).json({ error: 'Action must be "approve" or "reject".' });
    return;
  }

  const db = loadDb();
  const msg = db.messages.find((m) => m.id === id);
  if (!msg) {
    res.status(404).json({ error: 'Message not found.' });
    return;
  }
  if (msg.deliveryStatus === 'sent') {
    res.status(409).json({ error: 'Already delivered messages cannot be re-reviewed.' });
    return;
  }

  const nowIso = new Date().toISOString();
  msg.reviewedAt = nowIso;
  msg.reviewedBy = req.authUser?.name || 'Workspace Admin';
  msg.reviewNote = note;

  if (action === 'approve') {
    msg.approvalStatus = 'approved';
    msg.scheduledFor = db.schedule.nextRunAt;
    msg.deliveryStatus = 'queued';
    msg.errorMessage = null;
    addActivity(db, {
      kind: 'message',
      title: 'Message approved for sending queue',
      detail: `${msg.sourceChatName} · Assigned to common schedule slot.`,
      tone: 'success',
    });
  } else {
    msg.approvalStatus = 'rejected';
    msg.scheduledFor = null;
    msg.deliveryStatus = 'not_sent_rejected';
    msg.errorMessage = null;
    addActivity(db, {
      kind: 'message',
      title: 'Message rejected',
      detail: `${msg.sourceChatName} · Excluded from sending queue.`,
      tone: 'neutral',
    });
  }

  recomputeChatCounters(db);
  saveDb(db);
  res.json({ message: msg });
});

app.post('/api/messages/bulk-review', requireAuth, (req: RawBodyRequest, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter((x: unknown) => typeof x === 'string') : [];
  const action = req.body?.action;

  if (ids.length === 0 || (action !== 'approve' && action !== 'reject')) {
    res.status(400).json({ error: 'Provide message IDs and a valid action ("approve" or "reject").' });
    return;
  }

  const db = loadDb();
  const nowIso = new Date().toISOString();
  let updated = 0;

  for (const msg of db.messages) {
    if (!ids.includes(msg.id) || msg.deliveryStatus === 'sent') continue;
    msg.reviewedAt = nowIso;
    msg.reviewedBy = req.authUser?.name || 'Workspace Admin';
    if (action === 'approve') {
      msg.approvalStatus = 'approved';
      msg.scheduledFor = db.schedule.nextRunAt;
      msg.deliveryStatus = 'queued';
      msg.errorMessage = null;
    } else {
      msg.approvalStatus = 'rejected';
      msg.scheduledFor = null;
      msg.deliveryStatus = 'not_sent_rejected';
      msg.errorMessage = null;
    }
    updated += 1;
  }

  if (updated > 0) {
    recomputeChatCounters(db);
    addActivity(db, {
      kind: 'message',
      title: `${updated} message${updated === 1 ? '' : 's'} ${action === 'approve' ? 'approved' : 'rejected'}`,
      detail: action === 'approve' ? 'Added to shared schedule queue.' : 'Removed from review queue.',
      tone: action === 'approve' ? 'success' : 'neutral',
    });
    saveDb(db);
  }

  res.json({ updated });
});

// Sample message ingestion + duplicate prevention test
app.post('/api/messages/simulate-sample', requireAuth, (req, res) => {
  const db = loadDb();
  const enabledChats = db.sourceChats.filter((c) => c.enabled);
  if (enabledChats.length === 0) {
    res.status(400).json({ error: 'Enable at least one source chat before adding sample messages.' });
    return;
  }

  const testDuplicate = Boolean(req.body?.testDuplicate);
  if (testDuplicate && db.messages.length > 0) {
    const existingId = db.messages[0].externalMessageId;
    if (db.processedExternalIds.includes(existingId)) {
      db.duplicatesPrevented += 1;
      addActivity(db, {
        kind: 'duplicate',
        title: 'Duplicate message blocked',
        detail: `Rejected duplicate external ID ${existingId} before entering review queue.`,
        tone: 'warning',
      });
      saveDb(db);
      res.json({
        inserted: 0,
        duplicatesBlocked: 1,
        duplicateExternalId: existingId,
      });
      return;
    }
  }

  const chat = enabledChats[Math.floor(Math.random() * enabledChats.length)];
  const sampleTemplates = [
    'Client shipment batch #882 cleared QA inspection. Ready for the evening summary.',
    'Updated SLA response window confirmed for enterprise priority accounts this week.',
    'Vendor confirmed packaging restock arrival tomorrow at 08:30 AM.',
    'Maintenance window completed ahead of schedule; all regional counters online.',
  ];
  const senderPool = ['Kavya Iyer', 'Sanjay Patel', 'Elena Rostova', 'Marcus Hall'];
  const externalMessageId = `sample_wamid_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;

  const msg: IncomingMessage = {
    id: `msg_${crypto.randomUUID().slice(0, 10)}`,
    externalMessageId,
    sourceChatId: chat.id,
    sourceChatName: chat.name,
    senderName: senderPool[Math.floor(Math.random() * senderPool.length)],
    senderPhone: chat.phoneOrId,
    content: sampleTemplates[Math.floor(Math.random() * sampleTemplates.length)],
    messageType: 'text',
    receivedAt: new Date().toISOString(),
    approvalStatus: 'pending',
    reviewedAt: null,
    reviewedBy: null,
    reviewNote: null,
    scheduledFor: null,
    deliveryStatus: 'awaiting_review',
    sentAt: null,
    metaMessageId: null,
    errorMessage: null,
    source: 'sample',
  };

  db.messages.unshift(msg);
  db.processedExternalIds.push(externalMessageId);
  recomputeChatCounters(db);
  addActivity(db, {
    kind: 'message',
    title: 'Sample incoming message added',
    detail: `${chat.name} · Awaiting manual approval (labeled as sample data).`,
    tone: 'neutral',
  });
  saveDb(db);

  res.status(201).json({
    inserted: 1,
    duplicatesBlocked: 0,
    message: msg,
  });
});

// Destination
app.get('/api/destination', requireAuth, (_req, res) => {
  const db = loadDb();
  res.json({
    destination: db.destination,
    connection: buildConnectionSnapshot(db.connectionState),
  });
});

app.put('/api/destination', requireAuth, (req, res) => {
  const type =
    req.body?.type === 'verified_business_number'
      ? 'verified_business_number'
      : 'official_business_group';
  const label = sanitizeText(req.body?.label, 90);
  const recipientId = sanitizeText(req.body?.recipientId, 80);
  const description = sanitizeText(req.body?.description, 260);
  const policyAcknowledged = Boolean(req.body?.policyAcknowledged);

  if (!label) {
    res.status(400).json({ error: 'Destination label is required.' });
    return;
  }
  if (!recipientId || !isValidWhatsAppPhoneOrId(recipientId)) {
    res.status(400).json({
      error:
        type === 'verified_business_number'
          ? 'Enter a valid international WhatsApp Business recipient number (e.g., +14155550199).'
          : 'Enter a valid official Meta WhatsApp Business Group ID.',
    });
    return;
  }
  if (!policyAcknowledged) {
    res.status(400).json({
      error: 'Confirm that this destination is officially supported by the Meta WhatsApp Business Platform.',
    });
    return;
  }

  const db = loadDb();
  const liveConnected = isLiveApiConfigured() && !db.connectionState.manuallyDisconnected;
  db.destination = {
    type,
    label,
    recipientId,
    description,
    connectionStatus: liveConnected ? 'format_valid_unverified' : 'not_configured',
    lastVerifiedAt: null,
    verificationNote: liveConnected
      ? 'Destination format validated. Click Verify Destination to confirm live API readiness.'
      : 'Saved locally. Live WhatsApp Business Cloud API credentials are required to verify delivery.',
    policyAcknowledged,
    updatedAt: new Date().toISOString(),
  };

  addActivity(db, {
    kind: 'connection',
    title: 'Destination updated',
    detail: `${label} (${type === 'official_business_group' ? 'Official Business Group' : 'Verified Business Number'})`,
    tone: 'neutral',
  });
  saveDb(db);
  res.json({ destination: db.destination });
});

app.post('/api/destination/verify', requireAuth, async (_req, res) => {
  const db = loadDb();
  if (!db.destination.recipientId) {
    res.status(400).json({ error: 'Save a destination ID or phone number first.' });
    return;
  }

  if (!isLiveApiConfigured() || db.connectionState.manuallyDisconnected) {
    db.destination.connectionStatus = 'not_configured';
    db.destination.lastVerifiedAt = new Date().toISOString();
    db.destination.verificationNote =
      'Cannot verify destination live: WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID are not configured or disconnected.';
    saveDb(db);
    res.json({ destination: db.destination, verified: false });
    return;
  }

  // Re-verify account access first via Meta Graph API (no test spam sent)
  const check = await verifyWhatsAppBusinessAccount();
  db.destination.lastVerifiedAt = new Date().toISOString();
  if (check.ok) {
    db.destination.connectionStatus = 'ready';
    db.destination.verificationNote =
      db.destination.type === 'official_business_group'
        ? 'Account token verified with Meta Graph API. Ensure this Business Group ID has Groups API access enabled on your WABA.'
        : 'Account token verified with Meta Graph API. Ensure the recipient has opted in or is within an active 24-hour customer service window.';
    saveDb(db);
    res.json({ destination: db.destination, verified: true });
    return;
  }

  db.destination.connectionStatus = 'error';
  db.destination.verificationNote = check.error || 'Meta Graph API verification failed.';
  saveDb(db);
  res.json({ destination: db.destination, verified: false });
});

// Common Schedule Settings
app.get('/api/schedule', requireAuth, (_req, res) => {
  const db = loadDb();
  const queuedMessages = db.messages
    .filter((m) => m.approvalStatus === 'approved' && m.deliveryStatus === 'queued')
    .sort((a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime());

  res.json({
    schedule: db.schedule,
    queuedCount: queuedMessages.length,
    queuedMessages,
    connection: buildConnectionSnapshot(db.connectionState),
  });
});

app.put('/api/schedule', requireAuth, (req, res) => {
  const sendTime = sanitizeText(req.body?.sendTime, 5);
  const timezone = sanitizeText(req.body?.timezone, 64) || 'UTC';

  if (!isValidTimeHHMM(sendTime)) {
    res.status(400).json({ error: 'Common sending time must use 24-hour HH:MM format.' });
    return;
  }
  if (!isValidTimezone(timezone)) {
    res.status(400).json({ error: 'Invalid IANA timezone selected.' });
    return;
  }

  const db = loadDb();
  db.schedule.sendTime = sendTime;
  db.schedule.timezone = timezone;
  db.schedule.nextRunAt = computeNextRunAt(sendTime, timezone);
  db.schedule.updatedAt = new Date().toISOString();
  syncApprovedMessagesSchedule(db);

  addActivity(db, {
    kind: 'schedule',
    title: 'Common sending time updated',
    detail: `All approved messages aligned to ${sendTime} (${timezone}).`,
    tone: 'success',
  });
  saveDb(db);

  const queuedMessages = db.messages.filter(
    (m) => m.approvalStatus === 'approved' && m.deliveryStatus === 'queued'
  );
  res.json({
    schedule: db.schedule,
    queuedCount: queuedMessages.length,
    queuedMessages,
  });
});

app.post('/api/schedule/toggle', requireAuth, (req, res) => {
  const isActive = Boolean(req.body?.isActive);
  const db = loadDb();
  db.schedule.isActive = isActive;
  db.schedule.updatedAt = new Date().toISOString();
  if (isActive) {
    db.schedule.nextRunAt = computeNextRunAt(db.schedule.sendTime, db.schedule.timezone);
    syncApprovedMessagesSchedule(db);
  }

  addActivity(db, {
    kind: 'schedule',
    title: isActive ? 'Scheduler started' : 'Scheduler paused',
    detail: isActive
      ? `Next execution scheduled for ${db.schedule.sendTime} (${db.schedule.timezone}).`
      : 'Approved messages will remain queued until the scheduler resumes.',
    tone: isActive ? 'success' : 'warning',
  });
  saveDb(db);
  res.json({ schedule: db.schedule });
});

app.post('/api/schedule/run-now', requireAuth, async (_req, res) => {
  const result = await runScheduledBatch('manual');
  const db = loadDb();
  res.json({ result, schedule: db.schedule });
});

// History
app.get('/api/history', requireAuth, (req, res) => {
  const db = loadDb();
  const status = sanitizeText(req.query.status, 32) || 'all';
  const search = sanitizeText(req.query.search, 120).toLowerCase();

  let list = [...db.messages].sort(
    (a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime()
  );

  if (status !== 'all') {
    if (status === 'failed') {
      list = list.filter(
        (m) => m.deliveryStatus === 'failed' || m.deliveryStatus === 'blocked_unconfigured'
      );
    } else if (status === 'pending') {
      list = list.filter((m) => m.approvalStatus === 'pending');
    } else if (status === 'queued') {
      list = list.filter((m) => m.deliveryStatus === 'queued');
    } else if (status === 'sent') {
      list = list.filter((m) => m.deliveryStatus === 'sent');
    } else if (status === 'rejected') {
      list = list.filter((m) => m.approvalStatus === 'rejected');
    }
  }

  if (search) {
    list = list.filter(
      (m) =>
        m.content.toLowerCase().includes(search) ||
        m.sourceChatName.toLowerCase().includes(search) ||
        m.senderName.toLowerCase().includes(search) ||
        (m.errorMessage && m.errorMessage.toLowerCase().includes(search)) ||
        (m.metaMessageId && m.metaMessageId.toLowerCase().includes(search))
    );
  }

  res.json({ history: list });
});

app.post('/api/history/:id/retry', requireAuth, (req, res) => {
  const id = sanitizeText(req.params.id, 64);
  const db = loadDb();
  const msg = db.messages.find((m) => m.id === id);
  if (!msg) {
    res.status(404).json({ error: 'History record not found.' });
    return;
  }
  if (msg.deliveryStatus !== 'failed' && msg.deliveryStatus !== 'blocked_unconfigured') {
    res.status(409).json({ error: 'Only failed or blocked messages can be re-queued.' });
    return;
  }

  msg.approvalStatus = 'approved';
  msg.deliveryStatus = 'queued';
  msg.scheduledFor = db.schedule.nextRunAt;
  msg.errorMessage = null;
  addActivity(db, {
    kind: 'schedule',
    title: 'Message re-queued for next slot',
    detail: `${msg.sourceChatName} message returned to the common sending queue.`,
    tone: 'neutral',
  });
  saveDb(db);
  res.json({ message: msg });
});

app.post('/api/settings/reset-sample', requireAuth, (_req, res) => {
  const current = loadDb();
  const reset = createSampleSeed(current.adminCredential);
  saveDb(reset);
  res.json({ ok: true });
});

// Unknown API routes return clean JSON 404
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Global error handler
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Server error:', err.message);
  if (!res.headersSent) {
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  }
});

// ---------- VITE DEV / STATIC PRODUCTION ----------

async function startServer(): Promise<void> {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get(/.*/, (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`WAS – WhatsApp Smart Scheduler running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
