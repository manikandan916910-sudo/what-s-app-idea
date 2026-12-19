import { useState } from 'react';
import { RefreshCw, Unplug, CheckCircle2, XCircle, Copy, Check, Shield } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatDateTime, getConnectionMeta } from '../lib/format';
import { StatusText } from '../components/StatusText';
import type { ConnectionInfo } from '../types/was';

interface ConnectionsPageProps {
  connection: ConnectionInfo | null;
  onUpdated: () => Promise<void>;
}

export function ConnectionsPage({ connection, onUpdated }: ConnectionsPageProps) {
  const [verifying, setVerifying] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger' | 'info'; text: string } | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  if (!connection) return null;

  const meta = getConnectionMeta(connection.status);
  const webhookFullUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${connection.webhookCallbackPath}`
      : connection.webhookCallbackPath;

  const envItems = [
    {
      key: 'WHATSAPP_ACCESS_TOKEN',
      present: connection.envConfigured.accessToken,
      required: true,
      note: 'Permanent System User token from Meta Business Suite',
    },
    {
      key: 'WHATSAPP_PHONE_NUMBER_ID',
      present: connection.envConfigured.phoneNumberId,
      required: true,
      note: `Numeric Phone Number ID (${connection.maskedPhoneNumberId || 'not set'})`,
    },
    {
      key: 'WHATSAPP_BUSINESS_ACCOUNT_ID',
      present: connection.envConfigured.businessAccountId,
      required: false,
      note: `Optional WABA reference (${connection.maskedBusinessAccountId || 'not set'})`,
    },
    {
      key: 'WHATSAPP_WEBHOOK_VERIFY_TOKEN',
      present: connection.envConfigured.webhookVerifyToken,
      required: true,
      note: 'Shared secret string used during Meta webhook challenge verification',
    },
    {
      key: 'WHATSAPP_APP_SECRET',
      present: connection.envConfigured.appSecret,
      required: true,
      note: 'Used for X-Hub-Signature-256 HMAC verification on incoming webhooks',
    },
  ];

  const handleVerify = async () => {
    setVerifying(true);
    setFeedback(null);
    try {
      const updated = await apiFetch<ConnectionInfo>('/api/connection/verify', { method: 'POST' });
      await onUpdated();
      if (updated.status === 'connected') {
        setFeedback({
          tone: 'success',
          text: 'Verified successfully against the official Meta WhatsApp Business Cloud API.',
        });
      } else {
        setFeedback({
          tone: 'danger',
          text: updated.lastError || 'Verification failed. Review your backend environment variables.',
        });
      }
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof Error ? err.message : 'Unable to run verification.',
      });
    } finally {
      setVerifying(false);
    }
  };

  const handleDisconnect = async () => {
    setDisconnecting(true);
    setFeedback(null);
    try {
      await apiFetch<ConnectionInfo>('/api/connection/disconnect', { method: 'POST' });
      await onUpdated();
      setFeedback({
        tone: 'info',
        text: 'Active session disconnected and scheduler paused. Remove environment secrets to revoke API access permanently.',
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof Error ? err.message : 'Unable to disconnect session.',
      });
    } finally {
      setDisconnecting(false);
    }
  };

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookFullUrl);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2000);
    } catch {
      setCopiedWebhook(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Connection Overview */}
      <section className="surface-card p-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-lg font-semibold text-slate-900">
                WhatsApp Business Cloud API
              </h2>
              <StatusText label={meta.label} tone={meta.tone} />
            </div>
            <p className="mt-1 text-sm text-slate-600">
              Official Meta Graph API {connection.graphApiVersion} · Credentials stay strictly on the Node.js backend
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleVerify}
              disabled={verifying}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 ${verifying ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{verifying ? 'Verifying...' : 'Verify & Connect'}</span>
            </button>
            <button
              type="button"
              onClick={handleDisconnect}
              disabled={disconnecting || connection.status === 'not_configured'}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <Unplug className="w-4 h-4" aria-hidden="true" />
              <span>Disconnect</span>
            </button>
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            className={`mt-5 rounded-lg border px-4 py-3 text-sm ${
              feedback.tone === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : feedback.tone === 'danger'
                  ? 'border-red-200 bg-red-50 text-red-900'
                  : 'border-slate-200 bg-slate-50 text-slate-800'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {connection.lastError && !feedback && (
          <div className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
            <p className="font-medium">Last verification error</p>
            <p className="mt-0.5 text-xs leading-relaxed">{connection.lastError}</p>
          </div>
        )}

        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <div>
            <p className="text-xs text-slate-500">Verified Business Name</p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {connection.verifiedAccount?.verifiedName || 'Not verified'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Display Phone Number</p>
            <p className="mt-1 font-mono text-sm font-medium text-slate-900 tabular-nums">
              {connection.verifiedAccount?.displayPhoneNumber || 'Not verified'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Quality Rating</p>
            <p className="mt-1 text-sm font-medium text-slate-900">
              {connection.verifiedAccount?.qualityRating || '—'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Last Verified Check</p>
            <p className="mt-1 font-mono text-sm text-slate-700 tabular-nums">
              {formatDateTime(connection.lastCheckedAt)}
            </p>
          </div>
        </div>
      </section>

      {/* Backend Environment Variable Checklist */}
      <section className="surface-card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">Backend Environment Configuration</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Set these keys in your server environment or Secrets panel. Values are never sent to the browser.
          </p>
        </div>

        <div className="divide-y divide-slate-200">
          {envItems.map((item) => (
            <div
              key={item.key}
              className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="font-mono text-xs sm:text-sm font-medium text-slate-900">
                  {item.key}{' '}
                  <span className="font-sans text-xs font-normal text-slate-500">
                    · {item.required ? 'Required' : 'Optional'}
                  </span>
                </p>
                <p className="text-xs text-slate-500 mt-0.5">{item.note}</p>
              </div>
              <div className="shrink-0">
                {item.present ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Configured on server
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
                    <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    Missing
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Webhook Callback Endpoint */}
      <section className="surface-card p-6 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Webhook Callback URL</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Register this endpoint in the Meta Developer Console under WhatsApp → Configuration and subscribe to{' '}
            <span className="font-mono text-slate-700">messages</span> events.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <code className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-xs text-slate-800 break-all">
            {webhookFullUrl}
          </code>
          <button
            type="button"
            onClick={handleCopyWebhook}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {copiedWebhook ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copy URL</span>
              </>
            )}
          </button>
        </div>

        <div className="pt-3 border-t border-slate-200 flex items-start gap-2.5 text-xs text-slate-600">
          <Shield className="w-4 h-4 text-[#128C7E] shrink-0 mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed">
            Unsigned webhook payloads are rejected automatically when{' '}
            <span className="font-mono text-slate-800">WHATSAPP_APP_SECRET</span> is missing or when{' '}
            <span className="font-mono text-slate-800">X-Hub-Signature-256</span> fails HMAC verification. Only
            eligible messages from enabled source chats enter the review queue.
          </p>
        </div>
      </section>
    </div>
  );
}
