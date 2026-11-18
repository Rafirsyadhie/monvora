import {
  Link as RACLink,
  Button as RACButton,
  type ButtonProps as RACButtonProps,
  type LinkProps as RACLinkProps,
} from 'react-aria-components';
import { cn } from '@/lib/cn';
import { Spinner } from './spinner';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'rail' | 'rail-ghost';
export type ButtonSize = 'sm' | 'md';
type Variant = ButtonVariant;
type Size = ButtonSize;

export interface ButtonProps extends Omit<RACButtonProps, 'className' | 'children'> {
  variant?: Variant;
  size?: Size;
  className?: string;
  children: React.ReactNode;
}

const base =
  'relative inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-control font-medium outline-none ' +
  'transition-[background-color,border-color,color,transform] duration-150 ease-out-strong ' +
  'data-pressed:scale-[0.97] data-focus-visible:outline-2 data-focus-visible:outline-offset-2 ' +
  'data-disabled:cursor-not-allowed data-disabled:opacity-45';

const variants: Record<Variant, string> = {
  primary:
    'bg-brand text-brand-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.12)] data-hovered:bg-brand-hover data-focus-visible:outline-brand',
  secondary:
    'border border-line-strong bg-surface text-ink data-hovered:border-ink-subtle data-hovered:bg-sunken data-focus-visible:outline-brand',
  ghost:
    'text-ink-muted data-hovered:bg-sunken data-hovered:text-ink data-focus-visible:outline-brand',
  danger:
    'bg-negative text-negative-ink data-hovered:brightness-95 data-focus-visible:outline-brand',
  /** On the navigation rail: the accent call to action. */
  rail: 'bg-rail-accent text-rail-accent-ink data-hovered:brightness-110 data-focus-visible:outline-rail-accent',
  /** On the navigation rail: quiet icon buttons. */
  'rail-ghost':
    'text-rail-muted data-hovered:bg-rail-raised data-hovered:text-rail-ink data-focus-visible:outline-rail-accent',
};

const sizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-[13px] pointer-coarse:h-10',
  md: 'h-9 px-4 text-sm pointer-coarse:h-11',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  children,
  isPending,
  ...props
}: ButtonProps) {
  return (
    <RACButton
      {...props}
      isPending={isPending}
      className={cn(base, variants[variant], sizes[size], className)}
    >
      {({ isPending: pending }) => (
        <>
          <span className={cn('inline-flex items-center gap-2', pending && 'invisible')}>
            {children}
          </span>
          {pending && (
            <span className="absolute inset-0 flex items-center justify-center">
              <Spinner label="Working" />
            </span>
          )}
        </>
      )}
    </RACButton>
  );
}

/** Navigation that looks like a button (e.g. "Create account" on a landing page). */
export function ButtonLink({
  variant = 'secondary',
  size = 'md',
  className,
  children,
  ...props
}: Omit<RACLinkProps, 'className' | 'children'> & {
  variant?: Variant;
  size?: Size;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <RACLink {...props} className={cn(base, variants[variant], sizes[size], className)}>
      {children}
    </RACLink>
  );
}

/** Inline text link in the accent color. */
export function TextLink({
  className,
  children,
  ...props
}: Omit<RACLinkProps, 'className' | 'children'> & {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <RACLink
      {...props}
      className={cn(
        'font-medium text-brand underline-offset-4 outline-none data-hovered:underline',
        'data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-brand',
        className,
      )}
    >
      {children}
    </RACLink>
  );
}
