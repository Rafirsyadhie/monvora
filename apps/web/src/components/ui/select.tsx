import { Check, ChevronDown } from 'lucide-react';
import {
  Button,
  FieldError,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
  Select as RACSelect,
  SelectValue,
  Text,
  type ListBoxItemProps,
  type SelectProps as RACSelectProps,
} from 'react-aria-components';
import { cn } from '@/lib/cn';
import { labelClass } from './field';

export interface SelectProps<T extends object> extends Omit<
  RACSelectProps<T>,
  'className' | 'children'
> {
  label: string;
  /** Keep the label for assistive tech but don't show it (e.g. compact toolbars). */
  hideLabel?: boolean;
  description?: string;
  errorMessage?: string;
  className?: string;
  children: React.ReactNode;
}

export function Select<T extends object>({
  label,
  hideLabel,
  description,
  errorMessage,
  className,
  children,
  ...props
}: SelectProps<T>) {
  return (
    <RACSelect {...props} className={cn('flex flex-col gap-1.5', className)}>
      <Label className={hideLabel ? 'sr-only' : labelClass}>{label}</Label>
      <Button
        className={
          'flex h-9 w-full items-center justify-between gap-2 rounded-control border border-line-strong bg-surface px-3 text-left text-sm text-ink outline-none ' +
          'transition-[border-color,box-shadow] duration-150 pointer-coarse:h-11 data-hovered:border-ink-subtle ' +
          'data-focus-visible:border-brand data-focus-visible:shadow-[0_0_0_3px_var(--brand-soft)] data-pressed:border-brand ' +
          'data-disabled:cursor-not-allowed data-disabled:bg-sunken data-disabled:text-ink-subtle data-disabled:hover:border-line-strong'
        }
      >
        <SelectValue className="truncate data-placeholder:text-ink-subtle" />
        <ChevronDown aria-hidden className="size-4 shrink-0 text-ink-muted" strokeWidth={1.75} />
      </Button>
      {description && (
        <Text slot="description" className="text-xs text-ink-muted">
          {description}
        </Text>
      )}
      <FieldError className="text-xs text-negative">{errorMessage}</FieldError>
      <Popover
        offset={4}
        className="min-w-(--trigger-width) rounded-overlay border border-line bg-surface p-1 shadow-overlay outline-none data-entering:animate-pop-in data-exiting:animate-pop-out"
      >
        <ListBox className="max-h-72 overflow-auto outline-none">{children}</ListBox>
      </Popover>
    </RACSelect>
  );
}

export function SelectItem({
  children,
  ...props
}: Omit<ListBoxItemProps, 'className' | 'children'> & { children: React.ReactNode }) {
  const textValue = typeof children === 'string' ? children : props.textValue;
  return (
    <ListBoxItem
      {...props}
      textValue={textValue}
      className={
        'flex cursor-default items-center justify-between gap-3 rounded-control px-2.5 py-2 text-sm text-ink outline-none ' +
        'data-focused:bg-sunken data-selected:font-medium'
      }
    >
      {({ isSelected }) => (
        <>
          <span className="truncate">{children}</span>
          {isSelected && <Check aria-hidden className="size-4 text-brand" strokeWidth={2} />}
        </>
      )}
    </ListBoxItem>
  );
}
