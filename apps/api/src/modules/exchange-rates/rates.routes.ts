import { Router } from 'express';
import { exchangeRateQuerySchema, todayIn } from '@monvora/shared';
import type { AppDatabase } from '../../db/client.js';
import { withUser } from '../../db/rls.js';
import { AppError } from '../../http/errors.js';
import { getAuth, parseInput } from '../../http/middleware.js';
import { loadMe } from '../me/me.service.js';
import type { RateService } from './rates.service.js';

export function exchangeRateRoutes(db: AppDatabase, rates: RateService): Router {
  const router = Router();

  /** A conversion preview, e.g. for the transaction form. Signed-in users only. */
  router.get('/quote', async (req, res) => {
    const query = parseInput(exchangeRateQuerySchema, req.query);
    const day =
      query.date ??
      (await withUser(db, getAuth(req), async (tx) =>
        todayIn((await loadMe(tx, getAuth(req))).profile.timezone),
      ));
    const quote = await rates.quote(query.from, query.to, day);
    if (!quote) {
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        'Exchange rates are unavailable right now. Try again in a few minutes.',
      );
    }
    res.json({ data: quote });
  });

  return router;
}
