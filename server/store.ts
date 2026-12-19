import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  ActivityEvent,
  ConnectionInfo,
  DestinationConfig,
  IncomingMessage,
  ScheduleConfig,
  SourceChat,
} from '../src/types/was.ts';

export interface StoredAdminCredential {
  email: string;
  name: string;
  salt: string;
  hash: string;
  claimedAt: string;
}

export interface WasDatabase {
  adminCredential: StoredAdminCredential | null;
  connectionState: {
    lastVerifiedAt: string | null;
    lastError: string | null;
    manuallyDisconnected: boolean;
    verifiedAccount: ConnectionInfo['verifiedAccount'];
  };
  sourceChats: SourceChat[];
  messages: IncomingMessage[];
  processedExternalIds: string[];
  duplicatesPrevented: number;
  destination: DestinationConfig;
  schedule: ScheduleConfig;
  activity: ActivityEvent[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'was-store.json');

export function isValidTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * Computes the next future ISO timestamp matching HH:MM in the specified IANA timezone.
 */
export function computeNextRunAt(sendTime: string, timezone: string, referenceDate = new Date()): string {
  const safeTz = isValidTimezone(timezone) ? timezone : 'UTC';
  const [targetHour, targetMinute] = sendTime.split(':').map((n) => Number.parseInt(n, 10));
  const safeHour = Number.isFinite(targetHour) ? targetHour : 18;
  const safeMin = Number.isFinite(targetMinute) ? targetMinute : 0;

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const getParts = (date: Date) => {
    const parts = formatter.formatToParts(date);
    const map: Record<string, number> = {};
    for (const p of parts) {
      if (p.type !== 'literal') {
        map[p.type] = Number.parseInt(p.value, 10);
      }
    }
    if (map.hour === 24) map.hour = 0;
    return map;
  };

  // Start from current date in the target timezone
  const nowParts = getParts(referenceDate);
  const candidateUtc = new Date(
    Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day, safeHour, safeMin, 0, 0)
  );

  // Determine timezone offset at candidate date
  const candidateParts = getParts(candidateUtc);
  const utcMinutes =
    Date.UTC(
      candidateParts.year,
      candidateParts.month - 1,
      candidateParts.day,
      candidateParts.hour,
      candidateParts.minute
    ) / 60000;
  const intendedMinutes =
    Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day, safeHour, safeMin) / 60000;
  const offsetMinutes = utcMinutes - intendedMinutes;

  let scheduled = new Date(candidateUtc.getTime() - offsetMinutes * 60000);
  if (scheduled.getTime() <= referenceDate.getTime() + 5000) {
    scheduled = new Date(scheduled.getTime() + 24 * 60 * 60 * 1000);
  }
  return scheduled.toISOString();
}

export function createSampleSeed(existingAdmin: StoredAdminCredential | null = null): WasDatabase {
  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3600 * 1000).toISOString();
  const daysAgo = (d: number, hourOffset = 0) =>
    new Date(now - (d * 24 + hourOffset) * 3600 * 1000).toISOString();

  const defaultTime = '18:00';
  const defaultTz = 'Asia/Kolkata';
  const nextRunAt = computeNextRunAt(defaultTime, defaultTz);

  const sourceChats: SourceChat[] = [
    {
      id: 'chat_ops_north',
      name: 'Regional Operations Desk',
      phoneOrId: '+14155550142',
      category: 'Operations',
      enabled: true,
      isSample: true,
      eligibilityStatus: 'sample_preview',
      lastMessageAt: hoursAgo(1.2),
      unreadPendingCount: 2,
      totalReceivedCount: 4,
      createdAt: daysAgo(6),
    },
    {
      id: 'chat_vendor_coord',
      name: 'Vendor Coordination Line',
      phoneOrId: '+14155550188',
      category: 'Logistics',
      enabled: true,
      isSample: true,
      eligibilityStatus: 'sample_preview',
      lastMessageAt: hoursAgo(2.6),
      unreadPendingCount: 1,
      totalReceivedCount: 3,
      createdAt: daysAgo(5),
    },
    {
      id: 'chat_enterprise_sup',
      name: 'Enterprise Support Escalations',
      phoneOrId: '+14155550164',
      category: 'Support',
      enabled: true,
      isSample: true,
      eligibilityStatus: 'sample_preview',
      lastMessageAt: hoursAgo(4.1),
      unreadPendingCount: 1,
      totalReceivedCount: 2,
      createdAt: daysAgo(4),
    },
    {
      id: 'chat_warehouse_east',
      name: 'East Hub Dispatch',
      phoneOrId: '+14155550195',
      category: 'Dispatch',
      enabled: true,
      isSample: true,
      eligibilityStatus: 'sample_preview',
      lastMessageAt: daysAgo(1, 2),
      unreadPendingCount: 0,
      totalReceivedCount: 1,
      createdAt: daysAgo(4),
    },
    {
      id: 'chat_legacy_archive',
      name: 'Legacy Intake (Paused)',
      phoneOrId: '+14155550121',
      category: 'Archive',
      enabled: false,
      isSample: true,
      eligibilityStatus: 'sample_preview',
      lastMessageAt: daysAgo(3, 5),
      unreadPendingCount: 0,
      totalReceivedCount: 0,
      createdAt: daysAgo(7),
    },
  ];

  const messages: IncomingMessage[] = [
    {
      id: 'msg_sample_101',
      externalMessageId: 'sample_wamid_00101',
      sourceChatId: 'chat_ops_north',
      sourceChatName: 'Regional Operations Desk',
      senderName: 'Rohan Mehta',
      senderPhone: '+14155550142',
      content: 'Evening shift handoff ready: 14 priority orders cleared customs and are scheduled for morning pickup.',
      messageType: 'text',
      receivedAt: hoursAgo(1.2),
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
    },
    {
      id: 'msg_sample_102',
      externalMessageId: 'sample_wamid_00102',
      sourceChatId: 'chat_ops_north',
      sourceChatName: 'Regional Operations Desk',
      senderName: 'Priya Nair',
      senderPhone: '+14155550142',
      content: 'Reminder: confirm cold-chain temperature logs before the 18:00 consolidated dispatch update goes out.',
      messageType: 'text',
      receivedAt: hoursAgo(1.8),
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
    },
    {
      id: 'msg_sample_103',
      externalMessageId: 'sample_wamid_00103',
      sourceChatId: 'chat_vendor_coord',
      sourceChatName: 'Vendor Coordination Line',
      senderName: 'David Chen',
      senderPhone: '+14155550188',
      content: 'Supplier lot #4482 revised ETA is tomorrow at 09:30. Packing slips have been attached to the portal.',
      messageType: 'text',
      receivedAt: hoursAgo(2.6),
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
    },
    {
      id: 'msg_sample_104',
      externalMessageId: 'sample_wamid_00104',
      sourceChatId: 'chat_enterprise_sup',
      sourceChatName: 'Enterprise Support Escalations',
      senderName: 'Hannah Brooks',
      senderPhone: '+14155550164',
      content: 'Customer renewal review for Meridian Health moved to Thursday 11:00 AM. Please notify the regional lead.',
      messageType: 'text',
      receivedAt: hoursAgo(4.1),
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
    },
    {
      id: 'msg_sample_105',
      externalMessageId: 'sample_wamid_00105',
      sourceChatId: 'chat_vendor_coord',
      sourceChatName: 'Vendor Coordination Line',
      senderName: 'Ananya Verma',
      senderPhone: '+14155550188',
      content: 'Freight carrier #19 confirmed dock bay 4 reservation for tonight. Tracking reference: FR-99210.',
      messageType: 'text',
      receivedAt: hoursAgo(5.5),
      approvalStatus: 'approved',
      reviewedAt: hoursAgo(5.0),
      reviewedBy: 'Workspace Admin',
      reviewNote: 'Include in daily consolidated brief.',
      scheduledFor: nextRunAt,
      deliveryStatus: 'queued',
      sentAt: null,
      metaMessageId: null,
      errorMessage: null,
      source: 'sample',
    },
    {
      id: 'msg_sample_106',
      externalMessageId: 'sample_wamid_00106',
      sourceChatId: 'chat_ops_north',
      sourceChatName: 'Regional Operations Desk',
      senderName: 'Rohan Mehta',
      senderPhone: '+14155550142',
      content: 'Safety briefing summary posted: all forklift batteries rotated and inspected with zero open incidents.',
      messageType: 'text',
      receivedAt: daysAgo(1, 1),
      approvalStatus: 'approved',
      reviewedAt: daysAgo(1, 0.5),
      reviewedBy: 'Workspace Admin',
      reviewNote: null,
      scheduledFor: nextRunAt,
      deliveryStatus: 'queued',
      sentAt: null,
      metaMessageId: null,
      errorMessage: null,
      source: 'sample',
    },
    {
      id: 'msg_sample_107',
      externalMessageId: 'sample_wamid_00107',
      sourceChatId: 'chat_enterprise_sup',
      sourceChatName: 'Enterprise Support Escalations',
      senderName: 'Carlos Ortiz',
      senderPhone: '+14155550164',
      content: 'Test ping — please ignore this internal draft line.',
      messageType: 'text',
      receivedAt: daysAgo(2, 2),
      approvalStatus: 'rejected',
      reviewedAt: daysAgo(2, 1.5),
      reviewedBy: 'Workspace Admin',
      reviewNote: 'Internal test noise; excluded from forward queue.',
      scheduledFor: null,
      deliveryStatus: 'not_sent_rejected',
      sentAt: null,
      metaMessageId: null,
      errorMessage: null,
      source: 'sample',
    },
    {
      id: 'msg_sample_108',
      externalMessageId: 'sample_wamid_00108',
      sourceChatId: 'chat_warehouse_east',
      sourceChatName: 'East Hub Dispatch',
      senderName: 'Meera Kapoor',
      senderPhone: '+14155550195',
      content: 'Sample dispatch alert: route 7 departure held 20 minutes awaiting manifest signature.',
      messageType: 'text',
      receivedAt: daysAgo(2, 6),
      approvalStatus: 'approved',
      reviewedAt: daysAgo(2, 5.5),
      reviewedBy: 'Workspace Admin',
      reviewNote: null,
      scheduledFor: daysAgo(2, 0),
      deliveryStatus: 'blocked_unconfigured',
      sentAt: null,
      metaMessageId: null,
      errorMessage:
        'Sample preview only: WhatsApp Business Cloud API credentials are not configured on the backend, so no live message was sent.',
      source: 'sample',
    },
  ];

  const activity: ActivityEvent[] = [
    {
      id: 'act_1',
      timestamp: hoursAgo(1.2),
      kind: 'message',
      title: 'Sample incoming message loaded',
      detail: 'Regional Operations Desk · 4 sample messages currently await manual review.',
      tone: 'neutral',
    },
    {
      id: 'act_2',
      timestamp: hoursAgo(5.0),
      kind: 'schedule',
      title: 'Approved message queued for common slot',
      detail: 'Vendor Coordination Line message assigned to the shared daily execution time.',
      tone: 'success',
    },
    {
      id: 'act_3',
      timestamp: daysAgo(2, 0),
      kind: 'delivery',
      title: 'Live dispatch held — credentials required',
      detail: 'No fake delivery recorded. Connect Meta Cloud API credentials in Settings -> Secrets to send live.',
      tone: 'warning',
    },
    {
      id: 'act_4',
      timestamp: daysAgo(2, 1.5),
      kind: 'message',
      title: 'Draft message rejected during review',
      detail: 'Excluded internal test ping from Enterprise Support Escalations.',
      tone: 'neutral',
    },
  ];

  return {
    adminCredential: existingAdmin,
    connectionState: {
      lastVerifiedAt: null,
      lastError: null,
      manuallyDisconnected: false,
      verifiedAccount: null,
    },
    sourceChats,
    messages,
    processedExternalIds: messages.map((m) => m.externalMessageId),
    duplicatesPrevented: 0,
    destination: {
      type: 'official_business_group',
      label: 'Operations Daily Brief (Unconfigured)',
      recipientId: '',
      description: 'Configure an official Meta-supported Business Group ID or verified WhatsApp Business recipient number.',
      connectionStatus: 'not_configured',
      lastVerifiedAt: null,
      verificationNote: 'Waiting for an official destination ID and live WhatsApp Business Cloud API credentials.',
      policyAcknowledged: true,
      updatedAt: new Date(now).toISOString(),
    },
    schedule: {
      sendTime: defaultTime,
      timezone: defaultTz,
      isActive: false,
      nextRunAt,
      lastRunAt: null,
      lastRunSummary: 'Scheduler has not executed a live batch yet.',
      updatedAt: new Date(now).toISOString(),
    },
    activity,
  };
}

let cachedDb: WasDatabase | null = null;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadDb(): WasDatabase {
  if (cachedDb) return cachedDb;
  ensureDataDir();

  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as WasDatabase;
      if (parsed && Array.isArray(parsed.sourceChats) && Array.isArray(parsed.messages)) {
        cachedDb = parsed;
        return cachedDb;
      }
    } catch (err) {
      console.error('Failed to read existing store, initializing fresh sample store:', err);
    }
  }

  cachedDb = createSampleSeed(null);
  saveDb(cachedDb);
  return cachedDb;
}

export function saveDb(db: WasDatabase): void {
  ensureDataDir();
  cachedDb = db;
  const tempPath = `${STORE_PATH}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tempPath, STORE_PATH);
}

export function addActivity(
  db: WasDatabase,
  event: Omit<ActivityEvent, 'id' | 'timestamp'>
): void {
  db.activity.unshift({
    id: `act_${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    ...event,
  });
  if (db.activity.length > 60) {
    db.activity = db.activity.slice(0, 60);
  }
}

export function recomputeChatCounters(db: WasDatabase): void {
  for (const chat of db.sourceChats) {
    const related = db.messages.filter((m) => m.sourceChatId === chat.id);
    chat.totalReceivedCount = related.length;
    chat.unreadPendingCount = related.filter((m) => m.approvalStatus === 'pending').length;
    if (related.length > 0) {
      const latest = related.reduce((acc, m) =>
        new Date(m.receivedAt).getTime() > new Date(acc.receivedAt).getTime() ? m : acc
      );
      chat.lastMessageAt = latest.receivedAt;
    }
  }
}

export function syncApprovedMessagesSchedule(db: WasDatabase): void {
  for (const msg of db.messages) {
    if (
      msg.approvalStatus === 'approved' &&
      (msg.deliveryStatus === 'queued' || msg.deliveryStatus === 'blocked_unconfigured')
    ) {
      if (msg.deliveryStatus === 'queued') {
        msg.scheduledFor = db.schedule.nextRunAt;
      }
    }
  }
}
