import { Router } from 'express';
import { reportQuerySchema } from '@monvora/shared';
import type { AppDatabase } from '../../db/client.js';
import { getAuth, parseInput } from '../../http/middleware.js';
import type { RateService } from '../exchange-rates/rates.service.js';
import * as service from './reports.service.js';

export function reportRoutes(db: AppDatabase, rates: RateService): Router {
  const router = Router();
  router.get('/', async (req, res) => {
    const query = parseInput(reportQuerySchema, req.query);
    res.json({ data: await service.getReport(db, rates, getAuth(req), query) });
  });
  return router;
}
