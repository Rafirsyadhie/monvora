import { Router } from 'express';
import { createAccountSchema, updateAccountSchema } from '@monvora/shared';
import type { AppDatabase } from '../../db/client.js';
import { getAuth, parseInput } from '../../http/middleware.js';
import { idParam, queryFlag, versionBody } from '../../http/params.js';
import type { RateService } from '../exchange-rates/rates.service.js';
import * as service from './accounts.service.js';

export function accountRoutes(db: AppDatabase, rates: RateService): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const data = await service.listAccounts(db, rates, getAuth(req), {
      includeArchived: queryFlag(req.query.includeArchived),
    });
    res.json({ data });
  });

  router.post('/', async (req, res) => {
    const data = await service.createAccount(
      db,
      rates,
      getAuth(req),
      parseInput(createAccountSchema, req.body),
    );
    res.status(201).json({ data });
  });

  router.get('/:id', async (req, res) => {
    res.json({ data: await service.getAccount(db, rates, getAuth(req), idParam(req)) });
  });

  router.patch('/:id', async (req, res) => {
    const input = parseInput(updateAccountSchema, req.body);
    res.json({ data: await service.updateAccount(db, rates, getAuth(req), idParam(req), input) });
  });

  router.post('/:id/archive', async (req, res) => {
    const { version } = parseInput(versionBody, req.body);
    res.json({
      data: await service.setArchived(db, rates, getAuth(req), idParam(req), version, true),
    });
  });

  router.post('/:id/unarchive', async (req, res) => {
    const { version } = parseInput(versionBody, req.body);
    res.json({
      data: await service.setArchived(db, rates, getAuth(req), idParam(req), version, false),
    });
  });

  router.delete('/:id', async (req, res) => {
    await service.deleteAccount(db, getAuth(req), idParam(req));
    res.status(204).end();
  });

  return router;
}
