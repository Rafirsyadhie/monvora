import { Check, Minus } from 'lucide-react';
import {
  Checkbox as RACCheckbox,
  Switch as RACSwitch,
  ToggleButton,
  ToggleButtonGroup,
  type CheckboxProps as RACCheckboxProps,
  type Key,
  type SwitchProps as RACSwitchProps,
} from 'react-aria-components';
import { cn } from '@/lib/cn';

export function Checkbox({
  children,
  className,
  ...props
}: Omit<RACCheckboxProps, 'className' | 'children'> & {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <RACCheckbox
      {...props}
      className={cn(
        'group flex min-h-9 cursor-default items-center gap-2.5 text-sm text-ink outline-none data-disabled:opacity-45',
        className,
      )}
    >
      {({ isSelected, isIndeterminate }) => (
        <>
          <span
            className={cn(
              'flex size-[18px] shrink-0 items-center justify-center rounded-control border transition-colors duration-150',
              'group-data-focus-visible:outline-2 group-data-focus-visible:outline-offset-2 group-data-focus-visible:outline-brand',
              isSelected || isIndeterminate
                ? 'border-brand bg-brand text-brand-ink'
                : 'border-line-strong bg-surface group-data-hovered:border-ink-subtle',
            )}
          >
            {isIndeterminate ? (
              <Minus aria-hidden className="size-3.5" strokeWidth={2.5} />
            ) : isSelected ? (
              <Check aria-hidden className="size-3.5" strokeWidth={2.5} />
            ) : null}
          </span>
          {children}
        </>
      )}
    </RACCheckbox>
  );
}

export function Switch({
  children,
  className,
  ...props
}: Omit<RACSwitchProps, 'className' | 'children'> & {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <RACSwitch
      {...props}
      className={cn(
        'group flex min-h-9 cursor-default items-center gap-2.5 text-sm text-ink outline-none data-disabled:opacity-45',
        className,
      )}
    >
      <span
        className={
          'flex h-5 w-9 shrink-0 items-center rounded-full border border-line-strong bg-sunken p-0.5 transition-colors duration-150 ' +
          'group-data-selected:border-brand group-data-selected:bg-brand ' +
          'group-data-focus-visible:outline-2 group-data-focus-visible:outline-offset-2 group-data-focus-visible:outline-brand'
        }
      >
        <span className="size-3.5 rounded-full bg-surface shadow-sm transition-transform duration-150 ease-out-strong group-data-selected:translate-x-4" />
      </span>
      {children}
    </RACSwitch>
  );
}

export interface SegmentOption {
  id: string;
  label: string;
}

/** Single-choice strip, e.g. a period filter. Segments are ruled, not floating chips. */
export function SegmentedControl({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: readonly SegmentOption[];
  value: string;
  onChange: (id: string) => void;
  className?: string;
}) {
  return (
    <ToggleButtonGroup
      aria-label={label}
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={new Set<Key>([value])}
      onSelectionChange={(keys) => {
        const [first] = keys;
        if (first != null) onChange(String(first));
      }}
      className={cn(
        'inline-flex divide-x divide-line-strong overflow-hidden rounded-control border border-line-strong bg-surface',
        className,
      )}
    >
      {options.map((o) => (
        <ToggleButton
          key={o.id}
          id={o.id}
          className={
            'h-8 whitespace-nowrap px-3 text-[13px] font-medium text-ink-muted outline-none transition-colors duration-150 pointer-coarse:h-10 ' +
            'data-hovered:bg-sunken data-hovered:text-ink data-selected:bg-brand-soft data-selected:text-brand ' +
            'data-focus-visible:relative data-focus-visible:z-10 data-focus-visible:outline-2 data-focus-visible:-outline-offset-2 data-focus-visible:outline-brand'
          }
        >
          {o.label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
