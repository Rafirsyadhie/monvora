import { Router } from 'express';
import type { AppDatabase } from '../../db/client.js';
import type { Logger } from '../../http/logger.js';
import { getAuth } from '../../http/middleware.js';
import { clientAddress, networkOf } from '../rate-limits/rate-limits.js';
import type { RateService } from '../exchange-rates/rates.service.js';
import { endDemo, startDemo } from './demo.service.js';

/** "Try the demo": anonymous sessions only. */
export function demoRoutes(
  db: AppDatabase,
  rates: RateService,
  logger: Logger,
  /** New demos per network per hour; the e2e environment raises it. */
  perHour?: number,
): Router {
  const router = Router();
  router.post('/', async (req, res) => {
    const network = networkOf(clientAddress(req));
    const { me, created } = await startDemo(db, rates, getAuth(req), { network, perHour });
    res.status(created ? 201 : 200).json({ data: me });
  });
  router.delete('/', async (req, res) => {
    await endDemo(db, getAuth(req), logger);
    res.status(204).end();
  });
  return router;
}
