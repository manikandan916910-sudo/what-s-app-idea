import { useEffect, useState, type FormEvent } from 'react';
import { Play, Pause, Save, Zap, Clock } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { COMMON_TIMEZONES, formatCountdown, formatDateTime } from '../lib/format';
import { StatusText } from '../components/StatusText';
import type { ConnectionInfo, IncomingMessage, ScheduleConfig } from '../types/was';

interface SchedulePageProps {
  schedule: ScheduleConfig | null;
  queuedMessages: IncomingMessage[];
  connection: ConnectionInfo | null;
  onRefresh: () => Promise<void>;
}

export function SchedulePage({ schedule, queuedMessages, connection, onRefresh }: SchedulePageProps) {
  const [sendTime, setSendTime] = useState('18:00');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [running, setRunning] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'warning' | 'danger'; text: string } | null>(null);

  useEffect(() => {
    if (schedule) {
      setSendTime(schedule.sendTime);
      setTimezone(schedule.timezone);
    }
  }, [schedule]);

  if (!schedule) return null;

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await apiFetch('/api/schedule', {
        method: 'PUT',
        body: JSON.stringify({ sendTime, timezone }),
      });
      await onRefresh();
      setFeedback({
        tone: 'success',
        text: `All ${queuedMessages.length} approved queued message(s) aligned to ${sendTime} (${timezone}).`,
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof Error ? err.message : 'Unable to save schedule.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async () => {
    setToggling(true);
    setFeedback(null);
    try {
      const nextState = !schedule.isActive;
      await apiFetch('/api/schedule/toggle', {
        method: 'POST',
        body: JSON.stringify({ isActive: nextState }),
      });
      await onRefresh();
      setFeedback({
        tone: nextState ? 'success' : 'warning',
        text: nextState
          ? `Scheduler started. Next execution at ${schedule.sendTime} (${schedule.timezone}).`
          : 'Scheduler paused. Approved messages remain queued until resumed.',
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof Error ? err.message : 'Could not update scheduler state.',
      });
    } finally {
      setToggling(false);
    }
  };

  const handleRunNow = async () => {
    setRunning(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        result: { processed: number; sent: number; failed: number; blocked: number; summary: string };
      }>('/api/schedule/run-now', { method: 'POST' });
      await onRefresh();
      setFeedback({
        tone: res.result.blocked > 0 || res.result.failed > 0 ? 'warning' : 'success',
        text: res.result.summary,
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof Error ? err.message : 'Unable to execute queue.',
      });
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Common Time Form */}
        <form onSubmit={handleSave} className="surface-card p-6 lg:col-span-2 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Common Schedule Time</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Every approved message uses this exact shared sending time for consolidated delivery.
              </p>
            </div>
            <StatusText
              label={schedule.isActive ? 'Scheduler Active' : 'Scheduler Paused'}
              tone={schedule.isActive ? 'success' : 'warning'}
            />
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label htmlFor="common-time" className="block text-sm font-medium text-slate-700 mb-1.5">
                Daily sending time (24-hour)
              </label>
              <input
                id="common-time"
                type="time"
                required
                value={sendTime}
                onChange={(e) => setSendTime(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 font-mono text-lg font-medium text-slate-900 tabular-nums focus:border-[#16A34A] focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20"
              />
            </div>

            <div>
              <label htmlFor="common-tz" className="block text-sm font-medium text-slate-700 mb-1.5">
                Timezone
              </label>
              <select
                id="common-tz"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-3 text-sm text-slate-900 focus:border-[#16A34A] focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20"
              >
                {COMMON_TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-slate-200">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0F172A] hover:bg-[#1E2D48] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              <span>{saving ? 'Applying...' : 'Apply Common Time'}</span>
            </button>

            <button
              type="button"
              disabled={toggling}
              onClick={handleToggle}
              className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                schedule.isActive
                  ? 'text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300'
                  : 'text-white bg-[#16A34A] hover:bg-[#15803D]'
              }`}
            >
              {schedule.isActive ? (
                <>
                  <Pause className="w-4 h-4" aria-hidden="true" />
                  <span>Pause Scheduler</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4" aria-hidden="true" />
                  <span>Start Scheduler</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={running || queuedMessages.length === 0}
              onClick={handleRunNow}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <Zap className="w-4 h-4" aria-hidden="true" />
              <span>{running ? 'Executing...' : 'Run Queue Now'}</span>
            </button>
          </div>
        </form>

        {/* Next Execution Card */}
        <aside className="surface-card p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Clock className="w-4 h-4 text-[#128C7E]" aria-hidden="true" />
            <span>Next Scheduled Execution</span>
          </div>

          <div>
            <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {schedule.sendTime}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              {formatDateTime(schedule.nextRunAt, schedule.timezone)}
            </p>
            <p className="text-xs text-[#128C7E] font-medium mt-0.5">
              {schedule.isActive ? formatCountdown(schedule.nextRunAt) : 'Paused — will not auto-run'}
            </p>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-2 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Approved in queue</span>
              <span className="font-mono font-medium text-slate-900 tabular-nums">
                {queuedMessages.length}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Last run</span>
              <span className="font-mono text-slate-700 tabular-nums">
                {formatDateTime(schedule.lastRunAt, schedule.timezone)}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Live API status</span>
              <span className="font-medium text-slate-800">
                {connection?.status === 'connected' ? 'Connected' : 'Not configured'}
              </span>
            </div>
          </div>

          {schedule.lastRunSummary && (
            <p className="pt-3 border-t border-slate-200 text-xs text-slate-600 leading-relaxed">
              {schedule.lastRunSummary}
            </p>
          )}
        </aside>
      </div>

      {/* Approved Messages Awaiting Shared Slot */}
      <section className="surface-card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Approved Messages Waiting for {schedule.sendTime}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Only approved items appear here; pending or rejected messages are excluded.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-600 tabular-nums">
            {queuedMessages.length} queued
          </span>
        </div>

        {queuedMessages.length === 0 ? (
          <div className="py-10 px-6 text-center text-sm text-slate-500">
            No approved messages are currently waiting in the queue.
          </div>
        ) : (
          <ul className="divide-y divide-slate-200">
            {queuedMessages.map((msg) => (
              <li key={msg.id} className="px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs text-slate-500">
                    <span className="font-medium text-slate-800">{msg.sourceChatName}</span>
                    <span aria-hidden="true" className="mx-1.5">
                      ·
                    </span>
                    <span>{msg.senderName}</span>
                  </p>
                  <p className="text-sm text-slate-800 mt-1 line-clamp-2">{msg.content}</p>
                </div>
                <div className="text-xs font-mono text-slate-600 whitespace-nowrap shrink-0 tabular-nums">
                  {formatDateTime(msg.scheduledFor, schedule.timezone)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
