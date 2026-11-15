import { AppError, pgErrorCode } from './errors.js';

/**
 * Turns a unique-constraint violation into a field-level 409 the UI can show
 * next to the right input. Anything else is rethrown untouched.
 */
export async function withUniqueGuard<T>(
  work: () => Promise<T>,
  field: string,
  message: string,
): Promise<T> {
  try {
    return await work();
  } catch (err) {
    if (pgErrorCode(err) === '23505') {
      throw new AppError('CONFLICT', message, [{ path: field, message }]);
    }
    throw err;
  }
}
