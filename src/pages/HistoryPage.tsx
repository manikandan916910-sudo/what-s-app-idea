import { useMemo, useState } from 'react';
import { Search, Download, RotateCcw } from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  formatDateTime,
  getApprovalMeta,
  getDeliveryMeta,
  neutralizeCsvCell,
} from '../lib/format';
import { StatusText } from '../components/StatusText';
import type { IncomingMessage, ScheduleConfig } from '../types/was';

interface HistoryPageProps {
  history: IncomingMessage[];
  schedule: ScheduleConfig | null;
  onRefresh: () => Promise<void>;
}

type HistoryFilter = 'all' | 'sent' | 'queued' | 'pending' | 'rejected' | 'failed';

export function HistoryPage({ history, schedule, onRefresh }: HistoryPageProps) {
  const [statusFilter, setStatusFilter] = useState<HistoryFilter>('all');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return history.filter((item) => {
      if (statusFilter === 'failed') {
        if (item.deliveryStatus !== 'failed' && item.deliveryStatus !== 'blocked_unconfigured') {
          return false;
        }
      } else if (statusFilter === 'pending') {
        if (item.approvalStatus !== 'pending') return false;
      } else if (statusFilter === 'queued') {
        if (item.deliveryStatus !== 'queued') return false;
      } else if (statusFilter === 'sent') {
        if (item.deliveryStatus !== 'sent') return false;
      } else if (statusFilter === 'rejected') {
        if (item.approvalStatus !== 'rejected') return false;
      }

      if (q) {
        const hit =
          item.sourceChatName.toLowerCase().includes(q) ||
          item.senderName.toLowerCase().includes(q) ||
          item.content.toLowerCase().includes(q) ||
          (item.errorMessage && item.errorMessage.toLowerCase().includes(q)) ||
          (item.metaMessageId && item.metaMessageId.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [history, statusFilter, search]);

  const handleRetry = async (item: IncomingMessage) => {
    setBusyId(item.id);
    setMessage(null);
    try {
      await apiFetch(`/api/history/${item.id}/retry`, { method: 'POST' });
      await onRefresh();
      setMessage('Message returned to the approved queue for the next common scheduled time.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Unable to re-queue message.');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = () => {
    const header = [
      'Source Chat',
      'Sender',
      'Message Content',
      'Approval Status',
      'Scheduled Time',
      'Delivery Status',
      'Meta Message ID',
      'Error Information',
    ].join(',');

    const rows = filtered.map((m) =>
      [
        neutralizeCsvCell(m.sourceChatName),
        neutralizeCsvCell(m.senderName),
        neutralizeCsvCell(m.content),
        neutralizeCsvCell(getApprovalMeta(m.approvalStatus).label),
        neutralizeCsvCell(formatDateTime(m.scheduledFor, schedule?.timezone)),
        neutralizeCsvCell(getDeliveryMeta(m.deliveryStatus).label),
        neutralizeCsvCell(m.metaMessageId || ''),
        neutralizeCsvCell(m.errorMessage || ''),
      ].join(',')
    );

    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `was-message-history-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const filterTabs: Array<{ id: HistoryFilter; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'pending', label: 'Pending' },
    { id: 'queued', label: 'Scheduled' },
    { id: 'sent', label: 'Delivered' },
    { id: 'rejected', label: 'Rejected' },
    { id: 'failed', label: 'Failed / Blocked' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filter history by status"
          className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start"
        >
          {filterTabs.map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px] sm:flex-initial">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search history..."
              className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#16A34A] focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20"
            />
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {message && (
        <div role="status" className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-800">
          {message}
        </div>
      )}

      <section className="surface-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[920px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-600">
                <th className="py-3 pl-5 pr-3">Source Chat</th>
                <th className="py-3 px-3">Message Content</th>
                <th className="py-3 px-3">Approval</th>
                <th className="py-3 px-3">Scheduled Time</th>
                <th className="py-3 px-3">Delivery Status</th>
                <th className="py-3 pl-3 pr-5">Error / Delivery Info</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm align-top">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-sm text-slate-500">
                    No message history records match this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const approval = getApprovalMeta(item.approvalStatus);
                  const delivery = getDeliveryMeta(item.deliveryStatus);
                  const canRetry =
                    item.deliveryStatus === 'failed' || item.deliveryStatus === 'blocked_unconfigured';

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 pl-5 pr-3 whitespace-nowrap">
                        <p className="font-medium text-slate-900 text-xs sm:text-sm">{item.sourceChatName}</p>
                        <p className="text-xs text-slate-500 mt-0.5">{item.senderName}</p>
                      </td>
                      <td className="py-3.5 px-3 max-w-xs">
                        <p className="text-xs sm:text-sm text-slate-800 leading-relaxed line-clamp-2">
                          {item.content}
                        </p>
                        <p className="text-xs text-slate-400 font-mono mt-1">
                          {item.source === 'sample' ? 'Sample data' : 'Webhook'} ·{' '}
                          {formatDateTime(item.receivedAt)}
                        </p>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <StatusText label={approval.label} tone={approval.tone} />
                      </td>
                      <td className="py-3.5 px-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                        {formatDateTime(item.scheduledFor, schedule?.timezone)}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <StatusText label={delivery.label} tone={delivery.tone} />
                      </td>
                      <td className="py-3.5 pl-3 pr-5 max-w-xs">
                        {item.metaMessageId ? (
                          <p className="font-mono text-xs text-emerald-700 break-all">
                            Meta ID: {item.metaMessageId}
                          </p>
                        ) : item.errorMessage ? (
                          <div className="space-y-2">
                            <p className="text-xs text-slate-700 leading-relaxed">{item.errorMessage}</p>
                            {canRetry && (
                              <button
                                type="button"
                                disabled={busyId === item.id}
                                onClick={() => handleRetry(item)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#128C7E] hover:text-[#0E6D62]"
                              >
                                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                                <span>Re-queue for next slot</span>
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
