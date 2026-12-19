import { maskIdentifier } from './security.ts';
import type { ConnectionInfo, DestinationType } from '../src/types/was.ts';

export interface WhatsAppEnvConfig {
  accessToken: string;
  phoneNumberId: string;
  businessAccountId: string;
  webhookVerifyToken: string;
  appSecret: string;
  graphApiVersion: string;
}

export function getWhatsAppEnvConfig(): WhatsAppEnvConfig {
  const versionRaw = process.env.WHATSAPP_GRAPH_API_VERSION?.trim() || 'v21.0';
  const safeVersion = /^v\d{2}\.\d$/.test(versionRaw) ? versionRaw : 'v21.0';
  return {
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN?.trim() || '',
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || '',
    businessAccountId: process.env.WHATSAPP_BUSINESS_ACCOUNT_ID?.trim() || '',
    webhookVerifyToken: process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim() || '',
    appSecret: process.env.WHATSAPP_APP_SECRET?.trim() || '',
    graphApiVersion: safeVersion,
  };
}

export function isLiveApiConfigured(): boolean {
  const cfg = getWhatsAppEnvConfig();
  return Boolean(cfg.accessToken && cfg.phoneNumberId);
}

export function buildConnectionSnapshot(stored: {
  lastVerifiedAt: string | null;
  lastError: string | null;
  manuallyDisconnected: boolean;
  verifiedAccount: ConnectionInfo['verifiedAccount'];
}): ConnectionInfo {
  const cfg = getWhatsAppEnvConfig();
  const envConfigured = {
    accessToken: Boolean(cfg.accessToken),
    phoneNumberId: Boolean(cfg.phoneNumberId),
    businessAccountId: Boolean(cfg.businessAccountId),
    webhookVerifyToken: Boolean(cfg.webhookVerifyToken),
    appSecret: Boolean(cfg.appSecret),
  };

  let status: ConnectionInfo['status'] = 'not_configured';
  if (stored.manuallyDisconnected) {
    status = 'disconnected';
  } else if (!envConfigured.accessToken || !envConfigured.phoneNumberId) {
    status = 'not_configured';
  } else if (stored.lastError) {
    status = 'error';
  } else if (stored.verifiedAccount && stored.lastVerifiedAt) {
    status = 'connected';
  } else {
    status = 'configured_unverified';
  }

  return {
    status,
    envConfigured,
    graphApiVersion: cfg.graphApiVersion,
    maskedPhoneNumberId: maskIdentifier(cfg.phoneNumberId),
    maskedBusinessAccountId: maskIdentifier(cfg.businessAccountId),
    webhookCallbackPath: '/api/webhook/whatsapp',
    verifiedAccount: stored.manuallyDisconnected ? null : stored.verifiedAccount,
    lastCheckedAt: stored.lastVerifiedAt,
    lastError: stored.lastError,
    manuallyDisconnected: stored.manuallyDisconnected,
  };
}

export async function verifyWhatsAppBusinessAccount(): Promise<{
  ok: boolean;
  account?: ConnectionInfo['verifiedAccount'];
  error?: string;
}> {
  const cfg = getWhatsAppEnvConfig();
  if (!cfg.accessToken || !cfg.phoneNumberId) {
    return {
      ok: false,
      error:
        'Missing WHATSAPP_ACCESS_TOKEN or WHATSAPP_PHONE_NUMBER_ID in backend environment variables. Configure them in Settings -> Secrets to verify a live account.',
    };
  }

  if (!/^\d{6,24}$/.test(cfg.phoneNumberId)) {
    return {
      ok: false,
      error: 'WHATSAPP_PHONE_NUMBER_ID must be a numeric Meta Phone Number ID.',
    };
  }

  const endpoint = `https://graph.facebook.com/${cfg.graphApiVersion}/${encodeURIComponent(cfg.phoneNumberId)}?fields=display_phone_number,verified_name,quality_rating,code_verification_status,account_mode`;

  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(12000),
    });

    const data = (await response.json().catch(() => ({}))) as {
      display_phone_number?: string;
      verified_name?: string;
      quality_rating?: string;
      code_verification_status?: string;
      account_mode?: string;
      error?: { message?: string; code?: number };
    };

    if (!response.ok) {
      return {
        ok: false,
        error: data?.error?.message
          ? `Meta API error (${data.error.code ?? response.status}): ${data.error.message}`
          : `Meta API returned HTTP ${response.status}. Verify your access token and Phone Number ID.`,
      };
    }

    return {
      ok: true,
      account: {
        verifiedName: data.verified_name || null,
        displayPhoneNumber: data.display_phone_number || null,
        qualityRating: data.quality_rating || null,
        codeVerificationStatus: data.code_verification_status || null,
        accountMode: data.account_mode || null,
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Network error reaching graph.facebook.com';
    return {
      ok: false,
      error: `Unable to reach Meta WhatsApp Cloud API: ${message}`,
    };
  }
}

export async function dispatchWhatsAppCloudMessage(params: {
  destinationType: DestinationType;
  destinationId: string;
  body: string;
}): Promise<{
  ok: boolean;
  metaMessageId?: string;
  error?: string;
  blockedUnconfigured?: boolean;
}> {
  const cfg = getWhatsAppEnvConfig();
  if (!cfg.accessToken || !cfg.phoneNumberId) {
    return {
      ok: false,
      blockedUnconfigured: true,
      error:
        'Live WhatsApp Business Cloud API credentials are not configured on the backend (WHATSAPP_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID). Delivery was not simulated.',
    };
  }

  if (!/^\d{6,24}$/.test(cfg.phoneNumberId)) {
    return {
      ok: false,
      error: 'Invalid WHATSAPP_PHONE_NUMBER_ID configured on the backend.',
    };
  }

  const normalizedTo =
    params.destinationType === 'verified_business_number'
      ? params.destinationId.replace(/[^\d]/g, '')
      : params.destinationId.trim();

  if (!normalizedTo) {
    return {
      ok: false,
      error: 'Destination recipient ID or phone number is empty.',
    };
  }

  const endpoint = `https://graph.facebook.com/${cfg.graphApiVersion}/${encodeURIComponent(cfg.phoneNumberId)}/messages`;

  const payload = {
    messaging_product: 'whatsapp',
    recipient_type: params.destinationType === 'official_business_group' ? 'group' : 'individual',
    to: normalizedTo,
    type: 'text',
    text: {
      preview_url: false,
      body: params.body.slice(0, 4096),
    },
  };

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });

    const data = (await response.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string; code?: number };
    };

    if (!response.ok || !data.messages?.[0]?.id) {
      return {
        ok: false,
        error: data?.error?.message
          ? `Meta API error (${data.error.code ?? response.status}): ${data.error.message}`
          : `Meta API failed with HTTP ${response.status}. Message was not delivered.`,
      };
    }

    return {
      ok: true,
      metaMessageId: data.messages[0].id,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Network error calling Meta API';
    return {
      ok: false,
      error: `Failed to reach WhatsApp Business Cloud API: ${message}`,
    };
  }
}
