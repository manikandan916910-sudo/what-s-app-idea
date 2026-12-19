import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  BarChart,
  Bar,
  Cell,
} from 'recharts';
import {
  ArrowRight,
  CalendarClock,
  Link2,
  Inbox,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { StatusText } from '../components/StatusText';
import {
  formatCountdown,
  formatDateTime,
  formatRelativeTime,
  getConnectionMeta,
  getDestinationStatusMeta,
} from '../lib/format';
import type { DashboardResponse, NavSection } from '../types/was';

interface DashboardPageProps {
  data: DashboardResponse | null;
  loading: boolean;
  onNavigate: (section: NavSection) => void;
}

export function DashboardPage({ data, loading, onNavigate }: DashboardPageProps) {
  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-24 rounded-xl bg-slate-200/70" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 h-80 rounded-xl bg-slate-200/70" />
          <div className="h-80 rounded-xl bg-slate-200/70" />
        </div>
      </div>
    );
  }

  if (!data) return null;

  const { metrics, connection, destination, schedule, dailyFlow, queueBreakdown, recentActivity, hasSampleData } =
    data;
  const connMeta = getConnectionMeta(connection.status);
  const destMeta = getDestinationStatusMeta(destination.connectionStatus);

  const kpis = [
    {
      label: 'Connected Chats',
      value: metrics.totalConnectedChats,
      meta: `${metrics.totalSourceChats} total configured`,
      action: () => onNavigate('chats'),
    },
    {
      label: 'Messages Received',
      value: metrics.messagesReceived,
      meta: `${metrics.duplicatesPrevented} duplicates blocked`,
      action: () => onNavigate('history'),
    },
    {
      label: 'Waiting Approval',
      value: metrics.waitingApproval,
      meta: metrics.waitingApproval > 0 ? 'Requires manual review' : 'Queue is clear',
      action: () => onNavigate('review'),
      highlight: metrics.waitingApproval > 0,
    },
    {
      label: 'Messages Scheduled',
      value: metrics.messagesScheduled,
      meta: schedule.isActive ? `Next run ${schedule.sendTime}` : 'Scheduler paused',
      action: () => onNavigate('schedule'),
    },
    {
      label: 'Messages Sent',
      value: metrics.messagesSent,
      meta: `${metrics.messagesFailed} failed or blocked`,
      action: () => onNavigate('history'),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Honest Operational Notice */}
      {connection.status !== 'connected' && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Live WhatsApp Business Cloud API is {connMeta.label.toLowerCase()}
              </p>
              <p className="mt-0.5 text-xs text-slate-700 leading-relaxed">
                {hasSampleData ? 'Displaying sample demonstration records. ' : ''}
                No fake connections or delivery confirmations are recorded. Add Meta credentials on the backend
                to enable live webhook ingestion and real message sending.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('connections')}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Open Connections</span>
          </button>
        </div>
      )}

      {/* 5-Column KPI Strip */}
      <section aria-label="Key messaging metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        {kpis.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={item.action}
            className="surface-card p-5 text-left hover:border-slate-300 transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#16A34A]"
          >
            <p className="text-xs font-medium text-slate-500">{item.label}</p>
            <p
              className={`mt-2 font-mono text-3xl font-semibold tracking-tight tabular-nums ${
                item.highlight ? 'text-amber-700' : 'text-slate-900'
              }`}
            >
              {item.value}
            </p>
            <p className="mt-1.5 text-xs text-slate-500">{item.meta}</p>
          </button>
        ))}
      </section>

      {/* Primary Charts Row */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="surface-card p-5 lg:col-span-2 flex flex-col">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">7-Day Message Flow</h2>
              <p className="text-xs text-slate-500">Incoming vs. approved and delivered volume</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span>Received</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#128C7E] font-medium">Approved</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#16A34A] font-medium">Delivered</span>
            </div>
          </div>

          <div className="h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailyFlow} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="wasReceivedFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0f172a" stopOpacity={0.14} />
                    <stop offset="95%" stopColor="#0f172a" stopOpacity={0.01} />
                  </linearGradient>
                  <linearGradient id="wasApprovedFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#16a34a" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#16a34a" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#64748b', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: '#64748b', fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: 'none',
                    borderRadius: '0.5rem',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                  itemStyle={{ color: '#e2e8f0' }}
                />
                <Area
                  type="monotone"
                  dataKey="received"
                  name="Received"
                  stroke="#0f172a"
                  strokeWidth={2}
                  fill="url(#wasReceivedFill)"
                />
                <Area
                  type="monotone"
                  dataKey="approved"
                  name="Approved"
                  stroke="#128c7e"
                  strokeWidth={2}
                  fill="url(#wasApprovedFill)"
                />
                <Area
                  type="monotone"
                  dataKey="sent"
                  name="Delivered"
                  stroke="#16a34a"
                  strokeWidth={2}
                  fillOpacity={0}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="surface-card p-5 flex flex-col">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900">Queue Breakdown</h2>
            <p className="text-xs text-slate-500">Current counts across all workflow stages</p>
          </div>
          <div className="h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={queueBreakdown}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 6, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fill: '#64748b', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={108}
                  tick={{ fill: '#334155', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: '#f1f5f9' }}
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: 'none',
                    borderRadius: '0.5rem',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" name="Messages" radius={[0, 4, 4, 0]} barSize={20}>
                  {queueBreakdown.map((entry) => (
                    <Cell key={entry.name} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Bottom Split: Operational Summary + Recent Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="surface-card p-5 space-y-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Workflow Status</h2>
            <p className="text-xs text-slate-500">Shared sending schedule and endpoint readiness</p>
          </div>

          <div className="divide-y divide-slate-200">
            <div className="pb-4 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-slate-500">WhatsApp Business Account</p>
                <p className="mt-1 text-sm font-medium text-slate-900">
                  {connection.verifiedAccount?.verifiedName || 'Cloud API Account'}
                </p>
              </div>
              <StatusText label={connMeta.label} tone={connMeta.tone} />
            </div>

            <div className="py-4 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs text-slate-500">Destination Target</p>
                <p className="mt-1 text-sm font-medium text-slate-900 truncate">{destination.label}</p>
                <p className="text-xs text-slate-500 font-mono mt-0.5 truncate">
                  {destination.recipientId || 'No ID configured'}
                </p>
              </div>
              <StatusText label={destMeta.label} tone={destMeta.tone} />
            </div>

            <div className="pt-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-500">Common Sending Time</p>
                  <p className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                    {schedule.sendTime}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {schedule.timezone} · {formatCountdown(schedule.nextRunAt)}
                  </p>
                </div>
                <StatusText
                  label={schedule.isActive ? 'Active' : 'Paused'}
                  tone={schedule.isActive ? 'success' : 'warning'}
                />
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('schedule')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0F172A] hover:bg-[#1E2D48] rounded-lg transition-colors whitespace-nowrap"
                >
                  <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Manage Schedule</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('review')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Inbox className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Review Queue</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="surface-card p-5 lg:col-span-2 flex flex-col">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Recent Activity</h2>
              <p className="text-xs text-slate-500">Latest reviews, deduplication checks, and schedule events</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#128C7E] hover:text-[#0F6E63] whitespace-nowrap"
            >
              <span>Full history</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {recentActivity.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-10 text-center">
              <CheckCircle2 className="w-6 h-6 text-slate-400 mb-2" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-700">No recent events recorded yet</p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-200">
              {recentActivity.map((event) => (
                <li key={event.id} className="py-3 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-1.5">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900">{event.title}</p>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{event.detail}</p>
                  </div>
                  <span
                    className="text-xs font-mono text-slate-500 whitespace-nowrap shrink-0 tabular-nums"
                    title={formatDateTime(event.timestamp)}
                  >
                    {formatRelativeTime(event.timestamp)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
