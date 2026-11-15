import { useId, useState } from 'react';
import { Input, Label, TextField, Text, FieldError } from 'react-aria-components';
import type { CurrencyCode } from '@monvora/shared';
import { labelClass, inputClass } from '@/components/ui/field';
import { cn } from '@/lib/cn';
import { formatAmountForInput, parseAmountInput } from '@/lib/amount-input';
import { formatMoney } from '@/lib/money';

/**
 * Money input that understands the user's number format and shows how it
 * reads the value ("= Rp 1.250.000") before anything is saved. The value
 * handed to the form is always a canonical decimal string, never a float.
 */
export function AmountInput({
  label,
  name,
  currency,
  locale,
  value,
  onChange,
  allowNegative = false,
  allowZero = true,
  isRequired,
  description,
  errorMessage,
  autoFocus,
  className,
}: {
  label: string;
  name: string;
  currency: CurrencyCode;
  locale: string;
  /** Canonical decimal string ('' when empty or invalid). */
  value: string;
  onChange: (value: string) => void;
  allowNegative?: boolean;
  allowZero?: boolean;
  isRequired?: boolean;
  description?: string;
  /** Server/submit-time error; parsing errors are shown automatically. */
  errorMessage?: string;
  autoFocus?: boolean;
  className?: string;
}) {
  const [text, setText] = useState(() => formatAmountForInput(value, locale));
  const [touched, setTouched] = useState(false);
  const previewId = useId();
  const parsed = text.trim()
    ? parseAmountInput(text, { locale, currency, allowNegative, allowZero })
    : null;
  const parseError = touched && parsed && !parsed.ok ? parsed.error : undefined;
  const error = parseError ?? errorMessage;

  return (
    <TextField
      name={name}
      value={text}
      onChange={(next) => {
        setText(next);
        const result = next.trim()
          ? parseAmountInput(next, { locale, currency, allowNegative, allowZero })
          : null;
        onChange(result?.ok ? result.value : '');
      }}
      onBlur={() => setTouched(true)}
      isRequired={isRequired}
      isInvalid={Boolean(error)}
      autoFocus={autoFocus}
      className={cn('flex flex-col gap-1.5', className)}
    >
      <Label className={labelClass}>{label}</Label>
      <div className="relative">
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-medium tracking-wide text-ink-muted"
        >
          {currency}
        </span>
        <Input
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          aria-describedby={previewId}
          className={cn(inputClass, 'figures pl-12 text-right text-[15px] font-medium')}
        />
      </div>
      <span
        id={previewId}
        className="figures min-h-4 text-right text-xs text-ink-muted"
        aria-live="polite"
      >
        {parsed?.ok && value ? `= ${formatMoney(value, currency, { locale }).text}` : ''}
      </span>
      {description && !error && (
        <Text slot="description" className="-mt-1 text-xs text-ink-muted">
          {description}
        </Text>
      )}
      <FieldError className="-mt-1 text-xs text-negative">{error}</FieldError>
    </TextField>
  );
}
