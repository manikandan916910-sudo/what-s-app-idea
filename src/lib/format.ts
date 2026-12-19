import type {
  ApprovalStatus,
  ConnectionState,
  DeliveryStatus,
  DestinationConfig,
} from '../types/was';

export function formatDateTime(iso: string | null, timeZone?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: timeZone || undefined,
    }).format(date);
  } catch {
    return date.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
}

export function formatRelativeTime(iso: string | null): string {
  if (!iso) return 'No activity yet';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60 && diffSec >= 0) return 'Just now';
  if (diffSec >= 60 && diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec >= 3600 && diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec >= 86400 && diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  return formatDateTime(iso);
}

export function formatCountdown(iso: string | null): string {
  if (!iso) return 'Not scheduled';
  const target = new Date(iso).getTime();
  if (Number.isNaN(target)) return 'Not scheduled';
  const diffMs = target - Date.now();
  if (diffMs <= 0) return 'Due now';
  const totalMin = Math.floor(diffMs / 60000);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return `In ${days}d ${remHours}h`;
  }
  if (hours > 0) return `In ${hours}h ${mins}m`;
  return `In ${Math.max(1, mins)}m`;
}

export const COMMON_TIMEZONES = [
  'Asia/Kolkata',
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Dubai',
  'Asia/Singapore',
  'Australia/Sydney',
];

export function getApprovalMeta(status: ApprovalStatus): { label: string; tone: 'warning' | 'success' | 'neutral' } {
  switch (status) {
    case 'approved':
      return { label: 'Approved', tone: 'success' };
    case 'rejected':
      return { label: 'Rejected', tone: 'neutral' };
    default:
      return { label: 'Pending Review', tone: 'warning' };
  }
}

export function getDeliveryMeta(status: DeliveryStatus): {
  label: string;
  tone: 'neutral' | 'warning' | 'success' | 'danger' | 'info';
} {
  switch (status) {
    case 'sent':
      return { label: 'Delivered', tone: 'success' };
    case 'queued':
      return { label: 'Scheduled', tone: 'info' };
    case 'sending':
      return { label: 'Sending', tone: 'info' };
    case 'failed':
      return { label: 'Failed', tone: 'danger' };
    case 'blocked_unconfigured':
      return { label: 'Blocked (API Unconfigured)', tone: 'warning' };
    case 'not_sent_rejected':
      return { label: 'Not Sent (Rejected)', tone: 'neutral' };
    default:
      return { label: 'Awaiting Review', tone: 'warning' };
  }
}

export function getConnectionMeta(status: ConnectionState): {
  label: string;
  tone: 'neutral' | 'warning' | 'success' | 'danger' | 'info';
} {
  switch (status) {
    case 'connected':
      return { label: 'Connected (Verified)', tone: 'success' };
    case 'configured_unverified':
      return { label: 'Credentials Set · Unverified', tone: 'warning' };
    case 'disconnected':
      return { label: 'Disconnected', tone: 'neutral' };
    case 'error':
      return { label: 'Connection Error', tone: 'danger' };
    default:
      return { label: 'Not Configured', tone: 'warning' };
  }
}

export function getDestinationStatusMeta(status: DestinationConfig['connectionStatus']): {
  label: string;
  tone: 'neutral' | 'warning' | 'success' | 'danger' | 'info';
} {
  switch (status) {
    case 'ready':
      return { label: 'API Ready', tone: 'success' };
    case 'format_valid_unverified':
      return { label: 'Saved · Unverified', tone: 'info' };
    case 'error':
      return { label: 'Verification Failed', tone: 'danger' };
    default:
      return { label: 'Not Configured', tone: 'warning' };
  }
}

export function neutralizeCsvCell(value: string): string {
  const safe = value.replace(/"/g, '""');
  const needsPrefix = /^[=+\-@\t\r]/.test(safe);
  return `"${needsPrefix ? `'${safe}` : safe}"`;
}
