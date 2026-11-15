import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import {
  Button,
  FieldError,
  Input,
  Label,
  TextField as RACTextField,
  Text,
  type TextFieldProps as RACTextFieldProps,
} from 'react-aria-components';
import { cn } from '@/lib/cn';
import { inputClass, labelClass } from './field';

export interface PasswordFieldProps extends Omit<
  RACTextFieldProps,
  'className' | 'children' | 'type'
> {
  label: string;
  /** Rendered at the end of the label row, e.g. a "Forgot password?" link. */
  labelAction?: React.ReactNode;
  description?: React.ReactNode;
  errorMessage?: string;
  className?: string;
  children?: React.ReactNode;
}

/** Password input with a show/hide toggle. The toggle never submits the form. */
export function PasswordField({
  label,
  labelAction,
  description,
  errorMessage,
  className,
  children,
  ...props
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  return (
    <RACTextField
      {...props}
      type={visible ? 'text' : 'password'}
      className={cn('flex flex-col gap-1.5', className)}
    >
      <div className="flex items-baseline justify-between gap-3">
        <Label className={labelClass}>{label}</Label>
        {labelAction && <span className="text-[13px]">{labelAction}</span>}
      </div>
      <div className="relative">
        <Input className={cn(inputClass, 'pr-11')} spellCheck={false} autoCapitalize="none" />
        <Button
          aria-label={visible ? 'Hide password' : 'Show password'}
          onPress={() => setVisible((v) => !v)}
          className={
            'absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-control text-ink-muted outline-none ' +
            'data-hovered:text-ink data-focus-visible:outline-2 data-focus-visible:-outline-offset-2 data-focus-visible:outline-brand pointer-coarse:w-11'
          }
        >
          {visible ? (
            <EyeOff aria-hidden className="size-4" strokeWidth={1.75} />
          ) : (
            <Eye aria-hidden className="size-4" strokeWidth={1.75} />
          )}
        </Button>
      </div>
      {description && (
        <Text slot="description" className="text-xs text-ink-muted">
          {description}
        </Text>
      )}
      {children}
      <FieldError className="text-xs text-negative">{errorMessage}</FieldError>
    </RACTextField>
  );
}
