import { Router } from 'express';
import { calendarQuerySchema } from '@monvora/shared';
import type { AppDatabase } from '../../db/client.js';
import { getAuth, parseInput } from '../../http/middleware.js';
import * as service from './calendar.service.js';

export function calendarRoutes(db: AppDatabase): Router {
  const router = Router();
  router.get('/', async (req, res) => {
    const query = parseInput(calendarQuerySchema, req.query);
    res.json({ data: await service.getCalendar(db, getAuth(req), query) });
  });
  return router;
}
