import { Router } from 'express';
import {
  createImportProfileSchema,
  importCommitSchema,
  importRequestSchema,
  updateImportProfileSchema,
} from '@monvora/shared';
import type { AppDatabase } from '../../db/client.js';
import { getAuth, parseInput } from '../../http/middleware.js';
import { idParam } from '../../http/params.js';
import type { RateService } from '../exchange-rates/rates.service.js';
import * as service from './imports.service.js';

/** CSV imports: preview, confirm (all or nothing), history with undo, and mapping profiles. */
export function importRoutes(db: AppDatabase, rates: RateService): Router {
  const router = Router();

  router.get('/profiles', async (req, res) => {
    res.json({ data: await service.listProfiles(db, getAuth(req)) });
  });
  router.post('/profiles', async (req, res) => {
    const input = parseInput(createImportProfileSchema, req.body);
    res.status(201).json({ data: await service.createProfile(db, getAuth(req), input) });
  });
  router.patch('/profiles/:id', async (req, res) => {
    const input = parseInput(updateImportProfileSchema, req.body);
    res.json({ data: await service.updateProfile(db, getAuth(req), idParam(req), input) });
  });
  router.delete('/profiles/:id', async (req, res) => {
    await service.deleteProfile(db, getAuth(req), idParam(req));
    res.status(204).end();
  });

  router.post('/preview', async (req, res) => {
    const input = parseInput(importRequestSchema, req.body);
    res.json({ data: await service.previewImport(db, getAuth(req), input) });
  });
  router.get('/', async (req, res) => {
    res.json({ data: await service.listImports(db, getAuth(req)) });
  });
  router.post('/', async (req, res) => {
    const input = parseInput(importCommitSchema, req.body);
    res.status(201).json({ data: await service.commitImport(db, rates, getAuth(req), input) });
  });
  router.delete('/:id', async (req, res) => {
    res.json({ data: await service.undoImport(db, getAuth(req), idParam(req)) });
  });

  return router;
}
