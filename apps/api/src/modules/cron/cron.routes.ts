import { createHash, timingSafeEqual } from 'node:crypto';
import { Router, type Request } from 'express';
import { addDays, todayIn } from '@monvora/shared';
import type { AuthContext } from '../../auth/types.js';
import type { AppDatabase } from '../../db/client.js';
import { AppError } from '../../http/errors.js';
import type { Logger } from '../../http/logger.js';
import type { RateService } from '../exchange-rates/rates.service.js';
import { deleteExpiredDemos } from '../demo/demo.service.js';
import { deleteOldWindows } from '../rate-limits/rate-limits.js';
import { usersWithDueRules } from '../recurring/recurring.repository.js';
import { runDue } from '../recurring/recurring.service.js';
import { usersWithUnconverted } from '../transactions/transactions.repository.js';
import { convertMissing } from '../transactions/transactions.service.js';

/** Stop starting new users after this long, well inside the function's 30 s limit. */
const TIME_BUDGET_MS = 20_000;
const MAX_USERS = 200;

/** Constant-time comparison of the bearer token with the configured secret. */
function authorized(req: Request, secret: string) {
  const given = req.headers.authorization ?? '';
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(given), digest(`Bearer ${secret}`));
}

const asUser = (userId: string): AuthContext => ({ userId, email: null, isAnonymous: false });

/**
 * Daily job (Vercel Cron, Hobby: once a day within the scheduled hour; delivery
 * is best effort and may repeat). Every step is idempotent, and the app also
 * catches up when it's opened, so a missed or repeated run is harmless.
 */
export function cronRoutes(
  db: AppDatabase,
  rates: RateService,
  secret: string | undefined,
  logger: Logger,
): Router {
  const router = Router();

  router.get('/daily', async (req, res) => {
    if (!secret) throw new AppError('SERVICE_UNAVAILABLE', 'Scheduled jobs are not configured.');
    if (!authorized(req, secret)) throw new AppError('UNAUTHENTICATED', 'Not allowed.');

    const started = Date.now();
    const now = new Date();
    const utcToday = now.toISOString().slice(0, 10);
    // Warm the rate cache once for everyone (today's latest ECB publication).
    const ratesReady = (await rates.ratesFor(utcToday)) !== null;

    const totals = {
      demosDeleted: 0,
      users: 0,
      posted: 0,
      pending: 0,
      failed: 0,
      converted: 0,
      stoppedEarly: false,
    };
    // Expired demos go first, so nothing below spends time on them.
    try {
      totals.demosDeleted = await deleteExpiredDemos(db, logger, now);
      await deleteOldWindows(db, now);
    } catch (error) {
      logger.error('Demo cleanup failed', { error: (error as Error).message });
    }
    // Today in the furthest-ahead time zone is at most tomorrow (UTC).
    for (const user of await usersWithDueRules(db, addDays(utcToday, 1), MAX_USERS)) {
      if (Date.now() - started > TIME_BUDGET_MS) {
        totals.stoppedEarly = true;
        break;
      }
      try {
        const result = await runDue(db, rates, asUser(user.userId), todayIn(user.timezone, now));
        totals.users += 1;
        totals.posted += result.posted;
        totals.pending += result.pending;
        totals.failed += result.failed;
      } catch (error) {
        logger.error('Recurring run failed for a user', { error: (error as Error).message });
      }
    }
    // Fill in conversions that were missing when rates were unavailable.
    if (ratesReady) {
      for (const userId of await usersWithUnconverted(db, MAX_USERS)) {
        if (Date.now() - started > TIME_BUDGET_MS) {
          totals.stoppedEarly = true;
          break;
        }
        totals.converted += (await convertMissing(db, rates, asUser(userId))).converted;
      }
    }
    logger.info('Daily job finished', totals);
    res.json({ data: totals });
  });

  return router;
}
