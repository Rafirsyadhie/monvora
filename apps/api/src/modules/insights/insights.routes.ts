import { Router } from 'express';
import type { AppDatabase } from '../../db/client.js';
import { getAuth } from '../../http/middleware.js';
import type { RateService } from '../exchange-rates/rates.service.js';
import * as service from './insights.service.js';

export function insightRoutes(db: AppDatabase, rates: RateService): Router {
  const router = Router();
  router.get('/', async (req, res) => {
    res.json({ data: await service.getInsights(db, rates, getAuth(req)) });
  });
  return router;
}
