import type { FormEvent, RefObject } from 'react';
import { Form } from 'react-aria-components';

/**
 * Form wiring shared by every auth screen: React Aria validation display,
 * focus-on-error after submit, and clearing a field's error while typing.
 * The input handler sits on a wrapper so React's own event bubbling delivers
 * it in the same batch as the field's change. Props come from useFormErrors().
 */
export function AuthForm({
  formRef,
  errors,
  onFieldInput,
  onSubmit,
  children,
}: {
  formRef: RefObject<HTMLFormElement | null>;
  errors: Record<string, string>;
  onFieldInput: (event: FormEvent<HTMLElement>) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  children: React.ReactNode;
}) {
  return (
    <div onInput={onFieldInput}>
      <Form
        ref={formRef}
        onSubmit={onSubmit}
        validationErrors={errors}
        validationBehavior="aria"
        className="flex flex-col gap-4"
      >
        {children}
      </Form>
    </div>
  );
}
