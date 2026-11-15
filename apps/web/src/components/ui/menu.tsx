import { MoreHorizontal } from 'lucide-react';
import {
  Button,
  Menu,
  MenuItem,
  MenuTrigger,
  Popover,
  type MenuItemProps,
} from 'react-aria-components';
import { cn } from '@/lib/cn';

/** "…" button opening a list of actions for one row. */
export function ActionMenu({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <MenuTrigger>
      <Button
        aria-label={label}
        className="flex size-8 items-center justify-center rounded-control text-ink-muted outline-none transition-colors data-hovered:bg-sunken data-hovered:text-ink data-pressed:bg-sunken data-focus-visible:outline-2 data-focus-visible:outline-brand pointer-coarse:size-10"
      >
        <MoreHorizontal aria-hidden className="size-4" strokeWidth={2} />
      </Button>
      <Popover
        placement="bottom end"
        offset={4}
        className="min-w-48 rounded-overlay border border-line bg-surface p-1 shadow-overlay outline-none data-entering:animate-pop-in data-exiting:animate-pop-out"
      >
        <Menu className="outline-none">{children}</Menu>
      </Popover>
    </MenuTrigger>
  );
}

export function ActionMenuItem({
  danger,
  children,
  ...props
}: Omit<MenuItemProps, 'className' | 'children'> & {
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <MenuItem
      {...props}
      className={cn(
        'flex cursor-default items-center gap-2 rounded-control px-2.5 py-2 text-sm outline-none data-focused:bg-sunken data-disabled:text-ink-subtle',
        danger ? 'text-negative' : 'text-ink',
      )}
    >
      {children}
    </MenuItem>
  );
}
