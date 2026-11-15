import type { Request } from 'express';
import { z } from 'zod';
import { AppError } from './errors.js';

const uuid = z.uuid();

/** A route id parameter; malformed ids are a 404 (nothing to find), not a crash. */
export function idParam(req: Request, name = 'id'): string {
  const value = req.params[name];
  if (!uuid.safeParse(value).success) throw new AppError('NOT_FOUND', 'Not found.');
  return String(value);
}

export const versionBody = z.object({ version: z.number().int().positive() }).strict();

/** Query-string booleans: only "true" and "1" count as true. */
export function queryFlag(value: unknown): boolean {
  return value === 'true' || value === '1';
}
