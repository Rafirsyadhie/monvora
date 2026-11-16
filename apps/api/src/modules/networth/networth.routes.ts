import { Router } from 'express';
import { createAssetSchema, updateAssetSchema, valuationSchema } from '@monvora/shared';
import type { AppDatabase } from '../../db/client.js';
import { getAuth, parseInput } from '../../http/middleware.js';
import { idParam, queryFlag, versionBody } from '../../http/params.js';
import type { RateService } from '../exchange-rates/rates.service.js';
import * as service from './networth.service.js';

/** Estimated assets (a house, a car): values the person keeps up to date. */
export function assetRoutes(db: AppDatabase, rates: RateService): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const includeArchived = queryFlag(req.query.includeArchived);
    res.json({ data: await service.listAssets(db, rates, getAuth(req), includeArchived) });
  });

  router.post('/', async (req, res) => {
    const input = parseInput(createAssetSchema, req.body);
    res.status(201).json({ data: await service.createAsset(db, rates, getAuth(req), input) });
  });

  router.delete('/valuations/:id', async (req, res) => {
    res.json({ data: await service.deleteValuation(db, rates, getAuth(req), idParam(req)) });
  });

  router.get('/:id', async (req, res) => {
    res.json({ data: await service.getAsset(db, rates, getAuth(req), idParam(req)) });
  });

  router.patch('/:id', async (req, res) => {
    const input = parseInput(updateAssetSchema, req.body);
    res.json({ data: await service.updateAsset(db, rates, getAuth(req), idParam(req), input) });
  });

  router.post('/:id/valuations', async (req, res) => {
    const input = parseInput(valuationSchema, req.body);
    res
      .status(201)
      .json({ data: await service.addValuation(db, rates, getAuth(req), idParam(req), input) });
  });

  router.post('/:id/archive', async (req, res) => {
    const { version } = parseInput(versionBody, req.body);
    const auth = getAuth(req);
    res.json({
      data: await service.setAssetArchived(db, rates, auth, idParam(req), version, true),
    });
  });

  router.post('/:id/unarchive', async (req, res) => {
    const { version } = parseInput(versionBody, req.body);
    const auth = getAuth(req);
    res.json({
      data: await service.setAssetArchived(db, rates, auth, idParam(req), version, false),
    });
  });

  router.delete('/:id', async (req, res) => {
    await service.deleteAsset(db, getAuth(req), idParam(req));
    res.status(204).end();
  });

  return router;
}

export function netWorthRoutes(db: AppDatabase, rates: RateService): Router {
  const router = Router();
  router.get('/', async (req, res) => {
    res.json({ data: await service.getNetWorth(db, rates, getAuth(req)) });
  });
  return router;
}
