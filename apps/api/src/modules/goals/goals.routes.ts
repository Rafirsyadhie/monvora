import { Router } from 'express';
import { contributionSchema, createGoalSchema, updateGoalSchema } from '@monvora/shared';
import type { AppDatabase } from '../../db/client.js';
import { getAuth, parseInput } from '../../http/middleware.js';
import { idParam, queryFlag, versionBody } from '../../http/params.js';
import type { RateService } from '../exchange-rates/rates.service.js';
import * as service from './goals.service.js';

export function goalRoutes(db: AppDatabase, rates: RateService): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    res.json({
      data: await service.listGoals(db, rates, getAuth(req), queryFlag(req.query.includeArchived)),
    });
  });

  router.post('/', async (req, res) => {
    const input = parseInput(createGoalSchema, req.body);
    res.status(201).json({ data: await service.createGoal(db, getAuth(req), input) });
  });

  router.delete('/contributions/:id', async (req, res) => {
    res.json({ data: await service.deleteContribution(db, getAuth(req), idParam(req)) });
  });

  router.get('/:id', async (req, res) => {
    res.json({ data: await service.getGoal(db, getAuth(req), idParam(req)) });
  });

  router.patch('/:id', async (req, res) => {
    const input = parseInput(updateGoalSchema, req.body);
    res.json({ data: await service.updateGoal(db, getAuth(req), idParam(req), input) });
  });

  router.post('/:id/contributions', async (req, res) => {
    const input = parseInput(contributionSchema, req.body);
    res.status(201).json({ data: await service.contribute(db, getAuth(req), idParam(req), input) });
  });

  router.post('/:id/archive', async (req, res) => {
    const { version } = parseInput(versionBody, req.body);
    res.json({ data: await service.setArchived(db, getAuth(req), idParam(req), version, true) });
  });

  router.post('/:id/unarchive', async (req, res) => {
    const { version } = parseInput(versionBody, req.body);
    res.json({ data: await service.setArchived(db, getAuth(req), idParam(req), version, false) });
  });

  router.delete('/:id', async (req, res) => {
    await service.deleteGoal(db, getAuth(req), idParam(req));
    res.status(204).end();
  });

  return router;
}
