import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/cn';

type Tone = 'info' | 'success' | 'warning' | 'danger';

const alertTones: Record<Tone, { box: string; icon: string; Icon: typeof Info }> = {
  info: { box: 'border border-line bg-surface', icon: 'text-brand', Icon: Info },
  success: { box: 'bg-positive-soft', icon: 'text-positive', Icon: CircleCheck },
  warning: { box: 'bg-warning-soft', icon: 'text-warning', Icon: TriangleAlert },
  danger: { box: 'bg-negative-soft', icon: 'text-negative', Icon: CircleAlert },
};

export function InlineAlert({
  tone = 'info',
  title,
  children,
  action,
  className,
}: {
  tone?: Tone;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  const { box, icon, Icon } = alertTones[tone];
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn('flex gap-3 rounded-control px-3.5 py-3 text-sm', box, className)}
    >
      <Icon aria-hidden className={cn('mt-px size-4 shrink-0', icon)} strokeWidth={2} />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-ink">{title}</p>
        {children && <div className="mt-0.5 text-ink-muted">{children}</div>}
      </div>
      {action && <div className="shrink-0 self-center">{action}</div>}
    </div>
  );
}

type TagTone = 'neutral' | 'brand' | 'positive' | 'warning' | 'negative';

const tagTones: Record<TagTone, string> = {
  neutral: 'bg-sunken text-ink-muted',
  brand: 'bg-brand-soft text-brand',
  positive: 'bg-positive-soft text-positive',
  warning: 'bg-warning-soft text-warning',
  negative: 'bg-negative-soft text-negative',
};

export function Tag({
  tone = 'neutral',
  children,
  className,
}: {
  tone?: TagTone;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-full px-2 text-[11px] font-semibold tracking-wide',
        tagTones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Placeholder block that matches the shape of the content it stands in for. */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cn('block animate-pulse bg-sunken', className)} />;
}
