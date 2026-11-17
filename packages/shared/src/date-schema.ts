import { z } from 'zod';

/**
 * A calendar date as 'YYYY-MM-DD'. Kept apart from dates.ts so the date
 * helpers (used on every page) load without zod.
 */
export const isoDateSchema = z.iso.date({ message: 'Use a valid date (YYYY-MM-DD).' });
