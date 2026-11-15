import { Router } from 'express';
import { completeOnboardingSchema } from '@monvora/shared';
import type { AppDatabase } from '../../db/client.js';
import { getAuth, parseInput } from '../../http/middleware.js';
import { completeOnboarding } from './onboarding.service.js';

export function onboardingRoutes(db: AppDatabase): Router {
  const router = Router();
  router.post('/', async (req, res) => {
    const input = parseInput(completeOnboardingSchema, req.body);
    const data = await completeOnboarding(db, getAuth(req), input);
    res.status(201).json({ data });
  });
  return router;
}
