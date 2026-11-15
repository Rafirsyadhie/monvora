import {
  FieldError,
  Input,
  Label,
  TextField as RACTextField,
  Text,
  TextArea,
  type TextFieldProps as RACTextFieldProps,
} from 'react-aria-components';
import type { CurrencyCode } from '@monvora/shared';
import { cn } from '@/lib/cn';

export const inputClass =
  'h-9 w-full rounded-control border border-line-strong bg-surface px-3 text-sm text-ink outline-none ' +
  'placeholder:text-ink-subtle transition-[border-color,box-shadow] duration-150 pointer-coarse:h-11 ' +
  'data-hovered:border-ink-subtle data-focused:border-brand data-focused:shadow-[0_0_0_3px_var(--brand-soft)] ' +
  'data-invalid:border-negative data-disabled:cursor-not-allowed data-disabled:bg-sunken data-disabled:text-ink-subtle';

export const labelClass = 'text-[13px] font-medium text-ink';

interface FieldChromeProps {
  label: string;
  description?: string;
  errorMessage?: string;
}

export interface TextFieldProps
  extends Omit<RACTextFieldProps, 'className' | 'children'>, FieldChromeProps {
  placeholder?: string;
  className?: string;
}

export function TextField({
  label,
  description,
  errorMessage,
  placeholder,
  className,
  ...props
}: TextFieldProps) {
  return (
    <RACTextField {...props} className={cn('flex flex-col gap-1.5', className)}>
      <Label className={labelClass}>{label}</Label>
      <Input className={inputClass} placeholder={placeholder} />
      {description && (
        <Text slot="description" className="text-xs text-ink-muted">
          {description}
        </Text>
      )}
      <FieldError className="text-xs text-negative">{errorMessage}</FieldError>
    </RACTextField>
  );
}

export interface AmountFieldProps extends Omit<TextFieldProps, 'type'> {
  currency: CurrencyCode;
}

/**
 * Money input. Deliberately a text field: number inputs and NumberField parse
 * into floating point. The value stays a decimal string end to end.
 */
export function AmountField({
  label,
  description,
  errorMessage,
  placeholder = '0',
  currency,
  className,
  ...props
}: AmountFieldProps) {
  return (
    <RACTextField {...props} className={cn('flex flex-col gap-1.5', className)}>
      <Label className={labelClass}>{label}</Label>
      <div className="relative">
        <span
          className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-medium tracking-wide text-ink-muted"
          aria-hidden
        >
          {currency}
        </span>
        <Input
          inputMode="decimal"
          autoComplete="off"
          placeholder={placeholder}
          className={cn(inputClass, 'figures pl-12 text-right text-[15px] font-medium')}
        />
      </div>
      {description && (
        <Text slot="description" className="text-xs text-ink-muted">
          {description}
        </Text>
      )}
      <FieldError className="text-xs text-negative">{errorMessage}</FieldError>
    </RACTextField>
  );
}

/** Multi-line text, e.g. notes. Grows with content up to a limit. */
export function TextAreaField({
  label,
  description,
  errorMessage,
  placeholder,
  rows = 2,
  className,
  ...props
}: TextFieldProps & { rows?: number }) {
  return (
    <RACTextField {...props} className={cn('flex flex-col gap-1.5', className)}>
      <Label className={labelClass}>{label}</Label>
      <TextArea
        rows={rows}
        placeholder={placeholder}
        className={cn(
          inputClass,
          'h-auto max-h-40 min-h-16 resize-y py-2 leading-snug pointer-coarse:h-auto',
        )}
      />
      {description && (
        <Text slot="description" className="text-xs text-ink-muted">
          {description}
        </Text>
      )}
      <FieldError className="text-xs text-negative">{errorMessage}</FieldError>
    </RACTextField>
  );
}
