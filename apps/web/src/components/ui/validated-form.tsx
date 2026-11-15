import type { FormEvent, RefObject } from 'react';
import { Form } from 'react-aria-components';
import { cn } from '@/lib/cn';

/**
 * Every Monvora form goes through this: React Aria validation display,
 * focus on the first invalid field after a failed submit, and a field's error
 * cleared on its first keystroke.
 *
 * Clearing on input matters for layout: React Aria would otherwise drop the
 * message on blur, so the click that blurs the field (e.g. on "Continue")
 * shifts the button mid-click and the click is lost.
 *
 * The input handler sits on a wrapper so React delivers it in the same batch
 * as the field's own change. Props come from useFormErrors().
 */
export function ValidatedForm({
  formRef,
  errors,
  onFieldInput,
  onSubmit,
  className,
  children,
}: {
  formRef: RefObject<HTMLFormElement | null>;
  errors: Record<string, string>;
  onFieldInput: (event: FormEvent<HTMLElement>) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div onInput={onFieldInput}>
      <Form
        ref={formRef}
        onSubmit={onSubmit}
        validationErrors={errors}
        validationBehavior="aria"
        className={cn('flex flex-col gap-4', className)}
      >
        {children}
      </Form>
    </div>
  );
}
