import { Link } from 'react-router';
import { cn } from '@/lib/cn';

/**
 * A list row that opens as a whole: put it on the row and a <CardLink> on its
 * title. Hover tints the row; keyboard focus on the title outlines the row.
 */
export const cardRowClass =
  'group relative -mx-2 rounded-control px-2 transition-colors duration-150 hover:bg-sunken ' +
  'has-[[data-card-link]:focus-visible]:outline-2 has-[[data-card-link]:focus-visible]:-outline-offset-2 has-[[data-card-link]:focus-visible]:outline-brand';

/**
 * The row's title as its link (the "stretched link" pattern). The click area
 * covers the whole row, but the link's accessible name is just the visible
 * title, as WCAG 2.5.3 asks, and the rest of the row reads as plain text
 * instead of one long link.
 */
export function CardLink({
  to,
  className,
  children,
}: {
  to: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      to={to}
      data-card-link=""
      className={cn(
        'outline-none after:absolute after:inset-0 after:rounded-control after:content-[""]',
        className,
      )}
    >
      {children}
    </Link>
  );
}
