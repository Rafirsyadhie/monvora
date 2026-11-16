import { Router } from 'express';
import { completeOnboardingSchema } from '@monvora/shared';
import type { AppDatabase } from '../../db/client.js';
import { AppError } from '../../http/errors.js';
import { getAuth, parseInput } from '../../http/middleware.js';
import { completeOnboarding } from './onboarding.service.js';

export function onboardingRoutes(db: AppDatabase): Router {
  const router = Router();
  router.post('/', async (req, res) => {
    const auth = getAuth(req);
    // Demo sessions are set up with example data by POST /api/demo instead.
    if (auth.isAnonymous)
      throw new AppError('FORBIDDEN', 'Demo sessions are set up automatically.');
    const input = parseInput(completeOnboardingSchema, req.body);
    const data = await completeOnboarding(db, auth, input);
    res.status(201).json({ data });
  });
  return router;
}
