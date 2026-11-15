import { Radio, RadioGroup, Label } from 'react-aria-components';
import { cn } from '@/lib/cn';
import { labelClass } from './field';

export interface RadioCardOption {
  id: string;
  title: string;
  detail?: React.ReactNode;
}

/** A small set of mutually exclusive choices shown side by side, each with an example. */
export function RadioCards({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: readonly RadioCardOption[];
  value: string;
  onChange: (id: string) => void;
  className?: string;
}) {
  return (
    <RadioGroup
      value={value}
      onChange={onChange}
      className={cn('flex flex-col gap-1.5', className)}
    >
      <Label className={labelClass}>{label}</Label>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((o) => (
          <Radio
            key={o.id}
            value={o.id}
            className={
              'cursor-default rounded-control border border-line-strong bg-surface px-3 py-2.5 outline-none transition-colors duration-150 ' +
              'data-hovered:border-ink-subtle data-selected:border-brand data-selected:bg-brand-soft ' +
              'data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-brand'
            }
          >
            <span className="block text-[13px] font-medium text-ink">{o.title}</span>
            {o.detail && (
              <span className="figures mt-0.5 block text-xs text-ink-muted">{o.detail}</span>
            )}
          </Radio>
        ))}
      </div>
    </RadioGroup>
  );
}
