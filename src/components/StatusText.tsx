import { AlertCircle, CheckCircle2, Clock, MinusCircle, ShieldAlert } from 'lucide-react';

interface StatusTextProps {
  label: string;
  tone?: 'positive' | 'warning' | 'danger' | 'neutral' | 'accent';
}

const TONE_MAP = {
  positive: { text: 'text-emerald-700', Icon: CheckCircle2 },
  warning: { text: 'text-amber-700', Icon: Clock },
  danger: { text: 'text-red-700', Icon: AlertCircle },
  neutral: { text: 'text-slate-600', Icon: MinusCircle },
  accent: { text: 'text-teal-700', Icon: ShieldAlert },
} as const;

export function StatusText({ label, tone = 'neutral' }: StatusTextProps) {
  const { text, Icon } = TONE_MAP[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${text}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function getStatusTone(status: string): StatusTextProps['tone'] {
  const s = status.toLowerCase();
  if (
    s.includes('verified') ||
    s.includes('approved') ||
    s.includes('confirmed') ||
    s.includes('completed') ||
    s.includes('filed') ||
    s.includes('resolved') ||
    s === 'low'
  ) {
    return 'positive';
  }
  if (
    s.includes('pending') ||
    s.includes('needs') ||
    s.includes('draft') ||
    s.includes('scheduled') ||
    s.includes('soon') ||
    s === 'medium' ||
    s === 'normal' ||
    s.includes('open')
  ) {
    return 'warning';
  }
  if (
    s.includes('action required') ||
    s.includes('flagged') ||
    s.includes('rejected') ||
    s.includes('escalated') ||
    s.includes('incomplete') ||
    s.includes('urgent') ||
    s.includes('high') ||
    s.includes('restricted') ||
    s.includes('cancelled')
  ) {
    return 'danger';
  }
  return 'neutral';
}
