import { Router } from 'express';
import {
  confirmOccurrenceSchema,
  createRecurringSchema,
  todayIn,
  updateRecurringSchema,
} from '@monvora/shared';
import type { AppDatabase } from '../../db/client.js';
import { withUser } from '../../db/rls.js';
import { getAuth, parseInput } from '../../http/middleware.js';
import { idParam, versionBody } from '../../http/params.js';
import type { RateService } from '../exchange-rates/rates.service.js';
import { loadMe } from '../me/me.service.js';
import * as service from './recurring.service.js';

export function recurringRoutes(db: AppDatabase, rates: RateService): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    res.json({ data: await service.listRules(db, getAuth(req)) });
  });

  router.post('/', async (req, res) => {
    const input = parseInput(createRecurringSchema, req.body);
    res.status(201).json({ data: await service.createRule(db, rates, getAuth(req), input) });
  });

  /** Catch-up: post anything due for the signed-in user (the app calls this on load). */
  router.post('/run', async (req, res) => {
    const auth = getAuth(req);
    const day = await withUser(db, auth, async (tx) =>
      todayIn((await loadMe(tx, auth)).profile.timezone),
    );
    res.json({ data: await service.runDue(db, rates, auth, day) });
  });

  router.post('/occurrences/:id/confirm', async (req, res) => {
    const input = parseInput(confirmOccurrenceSchema, req.body ?? {});
    res.json({
      data: await service.confirmOccurrence(db, rates, getAuth(req), idParam(req), input),
    });
  });

  router.post('/occurrences/:id/skip', async (req, res) => {
    res.json({ data: await service.skipOccurrence(db, getAuth(req), idParam(req)) });
  });

  router.get('/:id', async (req, res) => {
    res.json({ data: await service.getRule(db, getAuth(req), idParam(req)) });
  });

  router.put('/:id', async (req, res) => {
    const input = parseInput(updateRecurringSchema, req.body);
    res.json({ data: await service.updateRule(db, rates, getAuth(req), idParam(req), input) });
  });

  for (const action of ['pause', 'resume', 'end'] as const) {
    router.post(`/:id/${action}`, async (req, res) => {
      const { version } = parseInput(versionBody, req.body);
      res.json({
        data: await service.setStatus(db, rates, getAuth(req), idParam(req), version, action),
      });
    });
  }

  router.delete('/:id', async (req, res) => {
    await service.deleteRule(db, getAuth(req), idParam(req));
    res.status(204).end();
  });

  return router;
}
