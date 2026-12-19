import { useMemo, useState, type FormEvent } from 'react';
import { Plus, Search, Trash2, CheckSquare, Square, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatRelativeTime } from '../lib/format';
import { StatusText } from '../components/StatusText';
import type { SourceChat } from '../types/was';

interface SourceChatsPageProps {
  chats: SourceChat[];
  onRefresh: () => Promise<void>;
}

const CATEGORIES = ['Operations', 'Logistics', 'Support', 'Dispatch', 'Sales', 'Archive'];

export function SourceChatsPage({ chats, onRefresh }: SourceChatsPageProps) {
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newCategory, setNewCategory] = useState('Operations');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return chats;
    return chats.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phoneOrId.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q)
    );
  }, [chats, search]);

  const allVisibleSelected =
    filtered.length > 0 && filtered.every((c) => selectedIds.includes(c.id));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filtered.map((c) => c.id));
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleToggleChat = async (chat: SourceChat) => {
    setBusyId(chat.id);
    setError(null);
    try {
      await apiFetch(`/api/chats/${chat.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !chat.enabled }),
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update source chat.');
    } finally {
      setBusyId(null);
    }
  };

  const handleBulk = async (enabled: boolean) => {
    if (selectedIds.length === 0) return;
    setError(null);
    try {
      await apiFetch('/api/chats/bulk-toggle', {
        method: 'POST',
        body: JSON.stringify({ ids: selectedIds, enabled }),
      });
      setSelectedIds([]);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk update failed.');
    }
  };

  const handleAddChat = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch('/api/chats', {
        method: 'POST',
        body: JSON.stringify({
          name: newName.trim(),
          phoneOrId: newPhone.trim(),
          category: newCategory,
        }),
      });
      setNewName('');
      setNewPhone('');
      setNewCategory('Operations');
      setShowAdd(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add source chat.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (chat: SourceChat) => {
    setBusyId(chat.id);
    setError(null);
    try {
      await apiFetch(`/api/chats/${chat.id}`, { method: 'DELETE' });
      setSelectedIds((prev) => prev.filter((x) => x !== chat.id));
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete source chat.');
    } finally {
      setBusyId(null);
    }
  };

  const enabledCount = chats.filter((c) => c.enabled).length;

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by name, number, or category..."
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#16A34A] focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs text-slate-500 font-mono tabular-nums mr-1">
            {enabledCount} of {chats.length} enabled
          </span>
          <button
            type="button"
            onClick={() => setShowAdd((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg transition-colors whitespace-nowrap"
          >
            {showAdd ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{showAdd ? 'Close Form' : 'Add Source Chat'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Inline Add Form */}
      {showAdd && (
        <form onSubmit={handleAddChat} className="surface-card p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Add Eligible Business Source Chat</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Only add opted-in WhatsApp Business conversations routed through your official Meta Cloud API webhook.
              Personal WhatsApp chats are not supported.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="chat-name" className="block text-xs font-medium text-slate-700 mb-1">
                Conversation name
              </label>
              <input
                id="chat-name"
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="West Coast Fulfillment"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#16A34A] focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20"
              />
            </div>
            <div>
              <label htmlFor="chat-phone" className="block text-xs font-medium text-slate-700 mb-1">
                WhatsApp number or Business ID
              </label>
              <input
                id="chat-phone"
                type="text"
                required
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="+14155550199"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm focus:border-[#16A34A] focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20"
              />
            </div>
            <div>
              <label htmlFor="chat-category" className="block text-xs font-medium text-slate-700 mb-1">
                Category
              </label>
              <select
                id="chat-category"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#16A34A] focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F172A] hover:bg-[#1E2D48] disabled:opacity-60 rounded-lg"
            >
              {submitting ? 'Saving...' : 'Save Source Chat'}
            </button>
          </div>
        </form>
      )}

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="rounded-lg border border-slate-200 bg-slate-900 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-medium font-mono tabular-nums">
            {selectedIds.length} selected
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleBulk(true)}
              className="px-3 py-1.5 text-xs font-semibold bg-[#16A34A] hover:bg-[#15803D] text-white rounded-md whitespace-nowrap"
            >
              Enable Selected
            </button>
            <button
              type="button"
              onClick={() => handleBulk(false)}
              className="px-3 py-1.5 text-xs font-semibold bg-slate-700 hover:bg-slate-600 text-white rounded-md whitespace-nowrap"
            >
              Disable Selected
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-2.5 py-1.5 text-xs text-slate-300 hover:text-white whitespace-nowrap"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Chats Table */}
      <section className="surface-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[760px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-600">
                <th className="py-3 pl-4 pr-2 w-10">
                  <button
                    type="button"
                    onClick={toggleSelectAll}
                    aria-label={allVisibleSelected ? 'Deselect all chats' : 'Select all chats'}
                    className="text-slate-500 hover:text-slate-900 flex items-center"
                  >
                    {allVisibleSelected ? (
                      <CheckSquare className="w-4 h-4 text-[#16A34A]" />
                    ) : (
                      <Square className="w-4 h-4" />
                    )}
                  </button>
                </th>
                <th className="py-3 px-3">Source Conversation</th>
                <th className="py-3 px-3">Category & Origin</th>
                <th className="py-3 px-3 text-right">Received</th>
                <th className="py-3 px-3 text-right">Pending</th>
                <th className="py-3 px-3">Last Activity</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 pl-3 pr-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-sm text-slate-500">
                    No matching source conversations found.
                  </td>
                </tr>
              ) : (
                filtered.map((chat) => {
                  const selected = selectedIds.includes(chat.id);
                  return (
                    <tr
                      key={chat.id}
                      className={`hover:bg-slate-50/80 transition-colors ${selected ? 'bg-emerald-50/40' : ''}`}
                    >
                      <td className="py-3.5 pl-4 pr-2">
                        <button
                          type="button"
                          onClick={() => toggleSelect(chat.id)}
                          aria-label={`Select ${chat.name}`}
                          className="text-slate-500 hover:text-slate-900 flex items-center"
                        >
                          {selected ? (
                            <CheckSquare className="w-4 h-4 text-[#16A34A]" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>
                      </td>
                      <td className="py-3.5 px-3">
                        <p className="font-medium text-slate-900">{chat.name}</p>
                        <p className="font-mono text-xs text-slate-500 mt-0.5 tabular-nums">{chat.phoneOrId}</p>
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-600">
                        <span>{chat.category}</span>
                        <span aria-hidden="true" className="mx-1.5 text-slate-300">
                          ·
                        </span>
                        <span>{chat.isSample ? 'Sample preview' : 'Business chat'}</span>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {chat.totalReceivedCount}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs font-medium tabular-nums">
                        <span className={chat.unreadPendingCount > 0 ? 'text-amber-700' : 'text-slate-500'}>
                          {chat.unreadPendingCount}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 font-mono text-xs text-slate-500 whitespace-nowrap tabular-nums">
                        {formatRelativeTime(chat.lastMessageAt)}
                      </td>
                      <td className="py-3.5 px-3">
                        <StatusText
                          label={chat.enabled ? 'Enabled' : 'Disabled'}
                          tone={chat.enabled ? 'success' : 'neutral'}
                        />
                      </td>
                      <td className="py-3.5 pl-3 pr-4">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={busyId === chat.id}
                            onClick={() => handleToggleChat(chat)}
                            className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                              chat.enabled
                                ? 'border-slate-300 text-slate-700 bg-white hover:bg-slate-50'
                                : 'border-[#16A34A] text-[#15803D] bg-emerald-50 hover:bg-emerald-100'
                            }`}
                          >
                            {chat.enabled ? 'Disable' : 'Enable'}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === chat.id}
                            onClick={() => handleDelete(chat)}
                            aria-label={`Remove ${chat.name}`}
                            className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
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
