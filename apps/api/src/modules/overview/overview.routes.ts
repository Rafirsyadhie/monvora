import { Router } from 'express';
import { overviewQuerySchema } from '@monvora/shared';
import type { AppDatabase } from '../../db/client.js';
import { getAuth, parseInput } from '../../http/middleware.js';
import { getOverview } from './overview.service.js';

export function overviewRoutes(db: AppDatabase): Router {
  const router = Router();
  router.get('/', async (req, res) => {
    const query = parseInput(overviewQuerySchema, req.query);
    res.json({ data: await getOverview(db, getAuth(req), query) });
  });
  return router;
}
