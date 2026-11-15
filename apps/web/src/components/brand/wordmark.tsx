import { cn } from '@/lib/cn';

/** Monvora wordmark: a petrol square and the name. Provisional until a logo exists. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'flex items-center gap-2 text-[15px] font-semibold tracking-tight text-ink',
        className,
      )}
    >
      <span aria-hidden className="size-2.5 bg-brand" />
      Monvora
    </span>
  );
}
