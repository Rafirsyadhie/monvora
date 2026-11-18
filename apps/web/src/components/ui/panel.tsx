import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/cn';
import { TextLink } from './button';

/** The card surface on its own, for panels that lay out their own header. */
export const panelClass =
  'rounded-[12px] border border-line bg-surface shadow-[0_1px_2px_rgb(26_25_22/0.04)] [--row-bg:var(--surface)]';

/**
 * A dashboard card: a titled region with an optional "see all" link. Lists
 * inside drop their last rule, so the card's edge closes them.
 */
export function Panel({
  id,
  title,
  detail,
  link,
  children,
  className,
}: {
  id: string;
  title: string;
  /** Muted text after the title, part of the heading (e.g. the date range). */
  detail?: string;
  link?: { href: string; label: string };
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn(panelClass, 'flex min-w-0 flex-col p-5 sm:p-6', className)}
    >
      <PanelHeader id={id} title={title} detail={detail} link={link} />
      {children}
    </section>
  );
}

export function PanelHeader({
  id,
  title,
  detail,
  link,
  className,
}: {
  id: string;
  title: string;
  detail?: string;
  link?: { href: string; label: string };
  className?: string;
}) {
  return (
    <div className={cn('mb-4 flex items-baseline justify-between gap-3', className)}>
      <h2 id={id} className="text-[15px] font-semibold tracking-tight text-ink">
        {title}
        {detail && <span className="font-normal text-ink-muted"> · {detail}</span>}
      </h2>
      {link && (
        <TextLink href={link.href} className="group inline-flex shrink-0 items-center text-[13px]">
          {link.label}
          <ChevronRight
            aria-hidden
            className="size-3.5 transition-transform duration-150 group-data-hovered:translate-x-0.5"
            strokeWidth={2.25}
          />
        </TextLink>
      )}
    </div>
  );
}

/** Rows inside a panel: hairlines between them, none after the last. */
export const panelListClass = '[&>li:last-child]:border-b-0';
