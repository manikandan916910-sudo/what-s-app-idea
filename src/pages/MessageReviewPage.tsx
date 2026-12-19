import { useMemo, useState } from 'react';
import {
  Check,
  X,
  Search,
  CopyCheck,
  PlusCircle,
  CheckSquare,
  Square,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatDateTime, getApprovalMeta, getDeliveryMeta } from '../lib/format';
import { StatusText } from '../components/StatusText';
import type { IncomingMessage, ScheduleConfig, SourceChat } from '../types/was';

interface MessageReviewPageProps {
  messages: IncomingMessage[];
  chats: SourceChat[];
  schedule: ScheduleConfig | null;
  onRefresh: () => Promise<void>;
}

type ReviewFilter = 'pending' | 'approved' | 'rejected' | 'all';

export function MessageReviewPage({ messages, chats, schedule, onRefresh }: MessageReviewPageProps) {
  const [filter, setFilter] = useState<ReviewFilter>('pending');
  const [chatFilter, setChatFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ tone: 'success' | 'warning' | 'danger'; text: string } | null>(null);

  const counts = useMemo(
    () => ({
      pending: messages.filter((m) => m.approvalStatus === 'pending').length,
      approved: messages.filter((m) => m.approvalStatus === 'approved').length,
      rejected: messages.filter((m) => m.approvalStatus === 'rejected').length,
      all: messages.length,
    }),
    [messages]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return messages.filter((m) => {
      if (filter !== 'all' && m.approvalStatus !== filter) return false;
      if (chatFilter !== 'all' && m.sourceChatId !== chatFilter) return false;
      if (
        q &&
        !m.content.toLowerCase().includes(q) &&
        !m.senderName.toLowerCase().includes(q) &&
        !m.sourceChatName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [messages, filter, chatFilter, search]);

  const selectable = filtered.filter((m) => m.deliveryStatus !== 'sent');
  const allSelected =
    selectable.length > 0 && selectable.every((m) => selectedIds.includes(m.id));

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(selectable.map((m) => m.id));
    }
  };

  const handleReview = async (msg: IncomingMessage, action: 'approve' | 'reject') => {
    setBusyId(msg.id);
    setBanner(null);
    try {
      await apiFetch(`/api/messages/${msg.id}/review`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      setSelectedIds((prev) => prev.filter((x) => x !== msg.id));
      await onRefresh();
      setBanner({
        tone: 'success',
        text:
          action === 'approve'
            ? `Approved and assigned to the shared sending slot (${schedule?.sendTime || 'scheduled time'}).`
            : 'Message rejected and excluded from the sending queue.',
      });
    } catch (err) {
      setBanner({
        tone: 'danger',
        text: err instanceof Error ? err.message : 'Unable to review message.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkReview = async (action: 'approve' | 'reject') => {
    if (selectedIds.length === 0) return;
    setBanner(null);
    try {
      const res = await apiFetch<{ updated: number }>('/api/messages/bulk-review', {
        method: 'POST',
        body: JSON.stringify({ ids: selectedIds, action }),
      });
      setSelectedIds([]);
      await onRefresh();
      setBanner({
        tone: 'success',
        text: `${res.updated} message(s) ${action === 'approve' ? 'approved for the common queue' : 'rejected'}.`,
      });
    } catch (err) {
      setBanner({
        tone: 'danger',
        text: err instanceof Error ? err.message : 'Bulk action failed.',
      });
    }
  };

  const handleSimulateSample = async (testDuplicate: boolean) => {
    setBanner(null);
    try {
      const res = await apiFetch<{
        inserted: number;
        duplicatesBlocked: number;
        duplicateExternalId?: string;
      }>('/api/messages/simulate-sample', {
        method: 'POST',
        body: JSON.stringify({ testDuplicate }),
      });
      await onRefresh();
      if (res.duplicatesBlocked > 0) {
        setBanner({
          tone: 'warning',
          text: `Duplicate prevented: external message ID ${res.duplicateExternalId} was already processed and blocked from entering the queue.`,
        });
      } else {
        setBanner({
          tone: 'success',
          text: 'Added 1 sample incoming message (labeled as sample data) for manual review.',
        });
        setFilter('pending');
      }
    } catch (err) {
      setBanner({
        tone: 'danger',
        text: err instanceof Error ? err.message : 'Action failed.',
      });
    }
  };

  const tabs: Array<{ id: ReviewFilter; label: string; count: number }> = [
    { id: 'pending', label: 'Pending Review', count: counts.pending },
    { id: 'approved', label: 'Approved', count: counts.approved },
    { id: 'rejected', label: 'Rejected', count: counts.rejected },
    { id: 'all', label: 'All Messages', count: counts.all },
  ];

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div
          role="tablist"
          aria-label="Filter messages by review status"
          className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start"
        >
          {tabs.map((t) => {
            const active = filter === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => {
                  setFilter(t.id);
                  setSelectedIds([]);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}{' '}
                <span className="font-mono tabular-nums text-slate-500 ml-1">{t.count}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleSimulateSample(false)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add Sample Incoming</span>
          </button>
          <button
            type="button"
            onClick={() => handleSimulateSample(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            <CopyCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Test Duplicate Guard</span>
          </button>
        </div>
      </div>

      {/* Search + Chat Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search message text, sender, or source chat..."
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#16A34A] focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20"
          />
        </div>

        <select
          value={chatFilter}
          onChange={(e) => setChatFilter(e.target.value)}
          aria-label="Filter by source chat"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-[#16A34A] focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20"
        >
          <option value="all">All source chats</option>
          {chats.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        {selectable.length > 0 && (
          <button
            type="button"
            onClick={toggleSelectAll}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            {allSelected ? (
              <CheckSquare className="w-4 h-4 text-[#16A34A]" />
            ) : (
              <Square className="w-4 h-4 text-slate-400" />
            )}
            <span>{allSelected ? 'Clear selection' : 'Select visible'}</span>
          </button>
        )}
      </div>

      {banner && (
        <div
          role="status"
          className={`rounded-lg border px-4 py-3 text-sm ${
            banner.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : banner.tone === 'warning'
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="rounded-lg bg-[#0F172A] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-mono tabular-nums">{selectedIds.length} message(s) selected</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleBulkReview('approve')}
              className="px-3 py-1.5 text-xs font-semibold bg-[#16A34A] hover:bg-[#15803D] rounded-md whitespace-nowrap"
            >
              Approve Selected
            </button>
            <button
              type="button"
              onClick={() => handleBulkReview('reject')}
              className="px-3 py-1.5 text-xs font-semibold bg-slate-700 hover:bg-slate-600 rounded-md whitespace-nowrap"
            >
              Reject Selected
            </button>
          </div>
        </div>
      )}

      {/* Message List */}
      <section className="surface-card overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <p className="text-sm font-medium text-slate-900">No messages match this view</p>
            <p className="mt-1 text-xs text-slate-500">
              Switch filter tabs or click &ldquo;Add Sample Incoming&rdquo; to preview the manual review flow.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-200">
            {filtered.map((msg) => {
              const approval = getApprovalMeta(msg.approvalStatus);
              const delivery = getDeliveryMeta(msg.deliveryStatus);
              const isSelected = selectedIds.includes(msg.id);
              const locked = msg.deliveryStatus === 'sent';

              return (
                <li
                  key={msg.id}
                  className={`p-5 transition-colors ${isSelected ? 'bg-emerald-50/40' : 'hover:bg-slate-50/60'}`}
                >
                  <div className="flex items-start gap-3.5">
                    {!locked ? (
                      <button
                        type="button"
                        onClick={() => toggleSelect(msg.id)}
                        aria-label={`Select message from ${msg.senderName}`}
                        className="mt-0.5 text-slate-400 hover:text-slate-900 shrink-0"
                      >
                        {isSelected ? (
                          <CheckSquare className="w-4.5 h-4.5 text-[#16A34A]" />
                        ) : (
                          <Square className="w-4.5 h-4.5" />
                        )}
                      </button>
                    ) : (
                      <span className="w-4.5 shrink-0" />
                    )}

                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                          <span className="text-sm font-semibold text-slate-900">{msg.senderName}</span>
                          <span aria-hidden="true">·</span>
                          <span>{msg.sourceChatName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-slate-500">
                            {formatDateTime(msg.receivedAt)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="text-slate-500">
                            {msg.source === 'sample' ? 'Sample data' : 'Verified webhook'}
                          </span>
                        </div>

                        <div className="flex items-center gap-3">
                          <StatusText label={approval.label} tone={approval.tone} />
                          {msg.approvalStatus === 'approved' && (
                            <StatusText label={delivery.label} tone={delivery.tone} />
                          )}
                        </div>
                      </div>

                      <p className="mt-2.5 text-sm text-slate-800 leading-relaxed max-w-3xl">
                        {msg.content}
                      </p>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="text-xs text-slate-500 font-mono">
                          ID: {msg.externalMessageId}
                          {msg.scheduledFor && msg.deliveryStatus === 'queued'
                            ? ` · Scheduled ${formatDateTime(msg.scheduledFor, schedule?.timezone)}`
                            : ''}
                        </div>

                        {!locked && (
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={busyId === msg.id || msg.approvalStatus === 'approved'}
                              onClick={() => handleReview(msg, 'approve')}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap"
                            >
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{msg.approvalStatus === 'approved' ? 'Approved' : 'Approve'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyId === msg.id || msg.approvalStatus === 'rejected'}
                              onClick={() => handleReview(msg, 'reject')}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-red-50 hover:text-red-700 hover:border-red-200 disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap"
                            >
                              <X className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{msg.approvalStatus === 'rejected' ? 'Rejected' : 'Reject'}</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {msg.errorMessage && (
                        <p className="mt-2.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                          {msg.errorMessage}
                        </p>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
