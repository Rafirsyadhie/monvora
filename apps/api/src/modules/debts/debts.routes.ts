import { Router } from 'express';
import { debtPaymentSchema, debtQuerySchema, debtTermsSchema } from '@monvora/shared';
import type { AppDatabase } from '../../db/client.js';
import { getAuth, parseInput } from '../../http/middleware.js';
import { idParam } from '../../http/params.js';
import type { RateService } from '../exchange-rates/rates.service.js';
import * as service from './debts.service.js';

export function debtRoutes(db: AppDatabase, rates: RateService): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    res.json({ data: await service.listDebts(db, rates, getAuth(req)) });
  });

  router.delete('/payments/:id', async (req, res) => {
    await service.deletePayment(db, getAuth(req), idParam(req));
    res.status(204).end();
  });

  router.get('/:id', async (req, res) => {
    const { payment } = parseInput(debtQuerySchema, req.query);
    res.json({ data: await service.getDebt(db, rates, getAuth(req), idParam(req), payment) });
  });

  router.put('/:id/terms', async (req, res) => {
    const input = parseInput(debtTermsSchema, req.body);
    res.json({ data: await service.saveTerms(db, getAuth(req), idParam(req), input) });
  });

  router.delete('/:id/terms', async (req, res) => {
    await service.removeTerms(db, getAuth(req), idParam(req));
    res.status(204).end();
  });

  router.post('/:id/payments', async (req, res) => {
    const input = parseInput(debtPaymentSchema, req.body);
    res.status(201).json({
      data: await service.recordPayment(db, rates, getAuth(req), idParam(req), input),
    });
  });

  return router;
}
