import { Router } from 'express';
import { z } from 'zod';
import {
  createTransactionSchema,
  listTransactionsQuerySchema,
  updateTransactionSchema,
} from '@monvora/shared';
import type { AppDatabase } from '../../db/client.js';
import { getAuth, parseInput } from '../../http/middleware.js';
import { idParam } from '../../http/params.js';
import type { RateService } from '../exchange-rates/rates.service.js';
import * as service from './transactions.service.js';

const deleteQuery = z.object({ version: z.coerce.number().int().positive() });

export function transactionRoutes(db: AppDatabase, rates: RateService): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const query = parseInput(listTransactionsQuerySchema, req.query);
    res.json({ data: await service.listTransactions(db, getAuth(req), query) });
  });

  router.post('/', async (req, res) => {
    const input = parseInput(createTransactionSchema, req.body);
    res.status(201).json({ data: await service.createTransaction(db, rates, getAuth(req), input) });
  });

  /** Fill in conversions that were missing because no rate was available at the time. */
  router.post('/convert-missing', async (req, res) => {
    res.json({ data: await service.convertMissing(db, rates, getAuth(req)) });
  });

  router.get('/:id', async (req, res) => {
    res.json({ data: await service.getTransaction(db, getAuth(req), idParam(req)) });
  });

  router.put('/:id', async (req, res) => {
    const input = parseInput(updateTransactionSchema, req.body);
    res.json({
      data: await service.updateTransaction(db, rates, getAuth(req), idParam(req), input),
    });
  });

  router.delete('/:id', async (req, res) => {
    const { version } = parseInput(deleteQuery, req.query);
    await service.deleteTransaction(db, getAuth(req), idParam(req), version);
    res.status(204).end();
  });

  return router;
}
