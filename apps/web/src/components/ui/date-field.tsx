import { parseDate } from '@internationalized/date';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  Button,
  Calendar,
  CalendarCell,
  CalendarGrid,
  DateInput,
  DatePicker,
  DateSegment,
  Dialog,
  FieldError,
  Group,
  Heading,
  Label,
  Popover,
  Text,
} from 'react-aria-components';
import { cn } from '@/lib/cn';
import { labelClass } from './field';

/** Calendar date picker. Value is a 'YYYY-MM-DD' string ('' when empty). */
export function DateField({
  label,
  name,
  value,
  onChange,
  isRequired,
  description,
  errorMessage,
  hideLabel,
  minValue,
  maxValue,
  className,
}: {
  label: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  isRequired?: boolean;
  description?: string;
  errorMessage?: string;
  hideLabel?: boolean;
  minValue?: string;
  maxValue?: string;
  className?: string;
}) {
  return (
    <DatePicker
      name={name}
      value={value ? parseDate(value) : null}
      onChange={(date) => onChange(date ? date.toString() : '')}
      isRequired={isRequired}
      isInvalid={Boolean(errorMessage)}
      minValue={minValue ? parseDate(minValue) : undefined}
      maxValue={maxValue ? parseDate(maxValue) : undefined}
      className={cn('group flex flex-col gap-1.5', className)}
    >
      <Label className={hideLabel ? 'sr-only' : labelClass}>{label}</Label>
      <Group
        className={
          'flex h-9 w-full items-center rounded-control border border-line-strong bg-surface pl-3 pr-1 text-sm text-ink transition-[border-color,box-shadow] duration-150 pointer-coarse:h-11 ' +
          'data-hovered:border-ink-subtle data-focus-within:border-brand data-focus-within:shadow-[0_0_0_3px_var(--brand-soft)] group-data-invalid:border-negative'
        }
      >
        <DateInput className="figures flex flex-1">
          {(segment) => (
            <DateSegment
              segment={segment}
              className="rounded-control px-0.5 outline-none data-placeholder:text-ink-subtle data-[type=literal]:px-0 data-focused:bg-brand-soft data-focused:text-brand"
            />
          )}
        </DateInput>
        <Button
          aria-label="Open calendar"
          className="flex size-7 items-center justify-center rounded-control text-ink-muted outline-none data-hovered:bg-sunken data-hovered:text-ink data-focus-visible:outline-2 data-focus-visible:outline-brand"
        >
          <CalendarDays aria-hidden className="size-4" strokeWidth={1.75} />
        </Button>
      </Group>
      {description && (
        <Text slot="description" className="text-xs text-ink-muted">
          {description}
        </Text>
      )}
      <FieldError className="text-xs text-negative">{errorMessage}</FieldError>
      <Popover
        offset={6}
        className="rounded-overlay border border-line bg-surface p-3 shadow-overlay outline-none data-entering:animate-pop-in data-exiting:animate-pop-out"
      >
        <Dialog className="outline-none">
          <Calendar>
            <header className="flex items-center justify-between pb-2">
              <Button
                slot="previous"
                className="flex size-8 items-center justify-center rounded-control text-ink-muted outline-none data-hovered:bg-sunken data-focus-visible:outline-2 data-focus-visible:outline-brand"
              >
                <ChevronLeft aria-hidden className="size-4" />
              </Button>
              <Heading className="text-sm font-semibold text-ink" />
              <Button
                slot="next"
                className="flex size-8 items-center justify-center rounded-control text-ink-muted outline-none data-hovered:bg-sunken data-focus-visible:outline-2 data-focus-visible:outline-brand"
              >
                <ChevronRight aria-hidden className="size-4" />
              </Button>
            </header>
            <CalendarGrid className="border-separate border-spacing-0.5 text-xs text-ink-muted">
              {(date) => (
                <CalendarCell
                  date={date}
                  className={
                    'figures flex size-8 items-center justify-center rounded-control text-sm text-ink outline-none ' +
                    'data-outside-month:invisible data-hovered:bg-sunken data-selected:bg-brand data-selected:text-brand-ink ' +
                    'data-disabled:text-ink-subtle data-focus-visible:outline-2 data-focus-visible:outline-brand'
                  }
                />
              )}
            </CalendarGrid>
          </Calendar>
        </Dialog>
      </Popover>
    </DatePicker>
  );
}
