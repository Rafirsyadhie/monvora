import { Router } from 'express';
import type { AppDatabase } from '../../db/client.js';
import { getMeHandler } from './me.controller.js';

export function meRoutes(db: AppDatabase): Router {
  const router = Router();
  router.get('/', getMeHandler(db));
  return router;
}
