import { Router } from 'express';
import { budgetQuerySchema, createBudgetSchema, updateBudgetSchema } from '@monvora/shared';
import type { AppDatabase } from '../../db/client.js';
import { getAuth, parseInput } from '../../http/middleware.js';
import { idParam, queryFlag, versionBody } from '../../http/params.js';
import * as service from './budgets.service.js';

export function budgetRoutes(db: AppDatabase): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const includeArchived = queryFlag(req.query.includeArchived);
    res.json({ data: await service.listBudgets(db, getAuth(req), includeArchived) });
  });

  router.post('/', async (req, res) => {
    const input = parseInput(createBudgetSchema, req.body);
    res.status(201).json({ data: await service.createBudget(db, getAuth(req), input) });
  });

  router.get('/:id', async (req, res) => {
    const { date } = parseInput(budgetQuerySchema, req.query);
    res.json({ data: await service.getBudget(db, getAuth(req), idParam(req), date) });
  });

  router.patch('/:id', async (req, res) => {
    const input = parseInput(updateBudgetSchema, req.body);
    res.json({ data: await service.updateBudget(db, getAuth(req), idParam(req), input) });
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
    await service.deleteBudget(db, getAuth(req), idParam(req));
    res.status(204).end();
  });

  return router;
}
