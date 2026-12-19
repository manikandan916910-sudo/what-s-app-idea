import { CheckCircle2, Clock, AlertTriangle, XCircle, MinusCircle } from 'lucide-react';

export type StatusTone = 'neutral' | 'warning' | 'success' | 'danger' | 'info';

interface StatusTextProps {
  label: string;
  tone: StatusTone;
  className?: string;
}

const TONE_MAP: Record<StatusTone, { text: string; Icon: typeof CheckCircle2 }> = {
  success: { text: 'text-emerald-700', Icon: CheckCircle2 },
  warning: { text: 'text-amber-700', Icon: AlertTriangle },
  danger: { text: 'text-red-700', Icon: XCircle },
  info: { text: 'text-teal-700', Icon: Clock },
  neutral: { text: 'text-slate-600', Icon: MinusCircle },
};

/**
 * Unboxed semantic status label paired with an explicit icon and text label
 * (no decorative pill capsule enclosures, never signals state by hue alone).
 */
export function StatusText({ label, tone, className = '' }: StatusTextProps) {
  const { text, Icon } = TONE_MAP[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${text} ${className}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
