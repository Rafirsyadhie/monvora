import { Router } from 'express';
import type { AppDatabase } from '../../db/client.js';
import { getMeHandler, updateMeHandler } from './me.controller.js';

export function meRoutes(db: AppDatabase): Router {
  const router = Router();
  router.get('/', getMeHandler(db));
  router.patch('/', updateMeHandler(db));
  return router;
}
