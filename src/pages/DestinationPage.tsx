import { useEffect, useState, type FormEvent } from 'react';
import { Save, ShieldCheck, Info } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatDateTime, getDestinationStatusMeta } from '../lib/format';
import { StatusText } from '../components/StatusText';
import type { ConnectionInfo, DestinationConfig, DestinationType } from '../types/was';

interface DestinationPageProps {
  destination: DestinationConfig | null;
  connection: ConnectionInfo | null;
  onRefresh: () => Promise<void>;
}

export function DestinationPage({ destination, connection, onRefresh }: DestinationPageProps) {
  const [type, setType] = useState<DestinationType>('official_business_group');
  const [label, setLabel] = useState('');
  const [recipientId, setRecipientId] = useState('');
  const [description, setDescription] = useState('');
  const [policyAcknowledged, setPolicyAcknowledged] = useState(true);
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'warning' | 'danger'; text: string } | null>(null);

  useEffect(() => {
    if (destination) {
      setType(destination.type);
      setLabel(destination.label);
      setRecipientId(destination.recipientId);
      setDescription(destination.description);
      setPolicyAcknowledged(destination.policyAcknowledged);
    }
  }, [destination]);

  if (!destination) return null;

  const statusMeta = getDestinationStatusMeta(destination.connectionStatus);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await apiFetch('/api/destination', {
        method: 'PUT',
        body: JSON.stringify({
          type,
          label: label.trim(),
          recipientId: recipientId.trim(),
          description: description.trim(),
          policyAcknowledged,
        }),
      });
      await onRefresh();
      setFeedback({
        tone: 'success',
        text: 'Destination configuration saved. Run Verify Destination to check live Cloud API readiness.',
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof Error ? err.message : 'Unable to save destination.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleVerify = async () => {
    setVerifying(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ destination: DestinationConfig; verified: boolean }>(
        '/api/destination/verify',
        { method: 'POST' }
      );
      await onRefresh();
      if (res.verified) {
        setFeedback({
          tone: 'success',
          text: res.destination.verificationNote || 'Destination verified against active Meta Cloud API account.',
        });
      } else {
        setFeedback({
          tone: 'warning',
          text: res.destination.verificationNote || 'Unable to verify destination live.',
        });
      }
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof Error ? err.message : 'Verification check failed.',
      });
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
      <form onSubmit={handleSave} className="surface-card p-6 lg:col-span-2 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Single Forwarding Destination</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              All approved messages are forwarded to this one official destination on the shared schedule.
            </p>
          </div>
          <StatusText label={statusMeta.label} tone={statusMeta.tone} />
        </div>

        {feedback && (
          <div
            role="status"
            className={`rounded-lg border px-4 py-3 text-sm ${
              feedback.tone === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : feedback.tone === 'warning'
                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                  : 'border-red-200 bg-red-50 text-red-900'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div>
          <span className="block text-sm font-medium text-slate-700 mb-2">
            Official Meta-supported destination type
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setType('official_business_group')}
              className={`p-4 rounded-xl border text-left transition-colors ${
                type === 'official_business_group'
                  ? 'border-[#16A34A] bg-emerald-50/50'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <p className="text-sm font-semibold text-slate-900">Official Business Group ID</p>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                For eligible WhatsApp Business accounts with Meta Groups API access enabled.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setType('verified_business_number')}
              className={`p-4 rounded-xl border text-left transition-colors ${
                type === 'verified_business_number'
                  ? 'border-[#16A34A] bg-emerald-50/50'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <p className="text-sm font-semibold text-slate-900">Verified Recipient Number</p>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Standard Meta Cloud API destination for an opted-in coordinator or team inbox.
              </p>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="dest-label" className="block text-sm font-medium text-slate-700 mb-1.5">
              Destination label
            </label>
            <input
              id="dest-label"
              type="text"
              required
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Operations Daily Brief"
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#16A34A] focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20"
            />
          </div>

          <div>
            <label htmlFor="dest-id" className="block text-sm font-medium text-slate-700 mb-1.5">
              {type === 'official_business_group' ? 'Official Group ID' : 'WhatsApp Phone Number'}
            </label>
            <input
              id="dest-id"
              type="text"
              required
              value={recipientId}
              onChange={(e) => setRecipientId(e.target.value)}
              placeholder={type === 'official_business_group' ? '1203630xxxxxxxx@g.us' : '+14155550199'}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-[#16A34A] focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20"
            />
          </div>
        </div>

        <div>
          <label htmlFor="dest-desc" className="block text-sm font-medium text-slate-700 mb-1.5">
            Notes / purpose
          </label>
          <textarea
            id="dest-desc"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Receives approved daily summaries from enabled business source conversations."
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#16A34A] focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20"
          />
        </div>

        <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={policyAcknowledged}
            onChange={(e) => setPolicyAcknowledged(e.target.checked)}
            className="mt-0.5 rounded border-slate-300 text-[#16A34A] focus:ring-[#16A34A]"
          />
          <span className="leading-relaxed">
            I confirm this destination is an officially supported WhatsApp Business Platform target and does not
            rely on unauthorized access to personal WhatsApp groups or scraping tools.
          </span>
        </label>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-200">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0F172A] hover:bg-[#1E2D48] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
            <span>{saving ? 'Saving...' : 'Save Destination'}</span>
          </button>
          <button
            type="button"
            disabled={verifying || !destination.recipientId}
            onClick={handleVerify}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-[#15803D] bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            <span>{verifying ? 'Checking...' : 'Verify Destination'}</span>
          </button>
        </div>
      </form>

      {/* Policy & Status Side Panel */}
      <aside className="space-y-4">
        <div className="surface-card p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Connection Details</h3>
          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Cloud API status</span>
              <span className="font-medium text-slate-900">
                {connection?.status === 'connected' ? 'Verified' : 'Not verified'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Last verified</span>
              <span className="font-mono text-slate-700 tabular-nums">
                {formatDateTime(destination.lastVerifiedAt)}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Last updated</span>
              <span className="font-mono text-slate-700 tabular-nums">
                {formatDateTime(destination.updatedAt)}
              </span>
            </div>
          </div>
          {destination.verificationNote && (
            <p className="pt-3 border-t border-slate-200 text-xs text-slate-600 leading-relaxed">
              {destination.verificationNote}
            </p>
          )}
        </div>

        <div className="surface-card p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Info className="w-4 h-4 text-[#128C7E]" aria-hidden="true" />
            <span>Meta Platform Policy Note</span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Meta&apos;s WhatsApp Business Cloud API does not permit unofficial automation of personal WhatsApp
            groups. Group delivery requires an eligible Business account enrolled in the official Groups API;
            otherwise, configure a verified opted-in business phone number as your single destination.
          </p>
        </div>
      </aside>
    </div>
  );
}
