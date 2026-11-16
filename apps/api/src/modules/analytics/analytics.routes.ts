import { Router } from 'express';
import { analyticsQuerySchema } from '@monvora/shared';
import type { AppDatabase } from '../../db/client.js';
import { getAuth, parseInput } from '../../http/middleware.js';
import * as service from './analytics.service.js';

export function analyticsRoutes(db: AppDatabase): Router {
  const router = Router();
  router.get('/', async (req, res) => {
    const query = parseInput(analyticsQuerySchema, req.query);
    res.json({ data: await service.getAnalytics(db, getAuth(req), query) });
  });
  return router;
}
