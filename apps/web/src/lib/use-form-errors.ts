import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';

/**
 * Field errors for React Aria's <Form validationErrors>.
 * - After a failed submit (and only then), focus moves to the first invalid field.
 * - A field's error disappears as soon as the person edits that field
 *   (React Aria alone keeps it until blur, contradicting live hints).
 *
 * Used through <AuthForm>. `onFieldInput` must stay a React handler, not a
 * native listener: a native listener runs before React's own change handling
 * and re-renders controlled inputs with their stale value.
 */
export function useFormErrors() {
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [focusRequest, setFocusRequest] = useState(0);

  useEffect(() => {
    if (focusRequest === 0) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [focusRequest]);

  /** Show the errors from a submit attempt; an empty object clears them. */
  const showErrors = useCallback((next: Record<string, string>) => {
    setErrors(next);
    if (Object.keys(next).length > 0) setFocusRequest((n) => n + 1);
  }, []);

  const onFieldInput = useCallback((event: FormEvent<HTMLElement>) => {
    const name = (event.target as HTMLInputElement | null)?.name;
    if (!name) return;
    setErrors((current) => {
      if (!(name in current)) return current;
      const { [name]: _cleared, ...rest } = current;
      return rest;
    });
  }, []);

  /** For pickers (Select, ComboBox) that don't fire input events. */
  const clearError = useCallback((name: string) => {
    setErrors((current) => {
      if (!(name in current)) return current;
      const { [name]: _cleared, ...rest } = current;
      return rest;
    });
  }, []);

  return { formRef, errors, setErrors: showErrors, onFieldInput, clearError };
}
