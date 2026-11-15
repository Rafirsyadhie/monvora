import { Router } from 'express';
import {
  createCategorySchema,
  reassignCategorySchema,
  updateCategorySchema,
} from '@monvora/shared';
import type { AppDatabase } from '../../db/client.js';
import { getAuth, parseInput } from '../../http/middleware.js';
import { idParam, queryFlag, versionBody } from '../../http/params.js';
import * as service from './categories.service.js';

export function categoryRoutes(db: AppDatabase): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const categories = await service.listCategories(
      db,
      getAuth(req),
      queryFlag(req.query.includeArchived),
    );
    res.json({ data: { categories } });
  });

  router.post('/', async (req, res) => {
    const data = await service.createCategory(
      db,
      getAuth(req),
      parseInput(createCategorySchema, req.body),
    );
    res.status(201).json({ data });
  });

  router.patch('/:id', async (req, res) => {
    const input = parseInput(updateCategorySchema, req.body);
    res.json({ data: await service.updateCategory(db, getAuth(req), idParam(req), input) });
  });

  router.post('/:id/archive', async (req, res) => {
    const { version } = parseInput(versionBody, req.body);
    res.json({ data: await service.setArchived(db, getAuth(req), idParam(req), version, true) });
  });

  router.post('/:id/unarchive', async (req, res) => {
    const { version } = parseInput(versionBody, req.body);
    res.json({ data: await service.setArchived(db, getAuth(req), idParam(req), version, false) });
  });

  router.post('/:id/reassign', async (req, res) => {
    const input = parseInput(reassignCategorySchema, req.body);
    res.json({ data: await service.reassignCategory(db, getAuth(req), idParam(req), input) });
  });

  router.delete('/:id', async (req, res) => {
    await service.deleteCategory(db, getAuth(req), idParam(req));
    res.status(204).end();
  });

  return router;
}
