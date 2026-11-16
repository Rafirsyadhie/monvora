import { Router } from 'express';
import { exportTransactionsQuerySchema } from '@monvora/shared';
import type { AppDatabase } from '../../db/client.js';
import { getAuth, parseInput } from '../../http/middleware.js';
import * as service from './export.service.js';

/** Downloads: transactions as CSV, and everything as JSON. Never cached. */
export function exportRoutes(db: AppDatabase): Router {
  const router = Router();

  router.get('/transactions.csv', async (req, res) => {
    const query = parseInput(exportTransactionsQuerySchema, req.query);
    const { csv, filename } = await service.transactionsCsv(db, getAuth(req), query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    // A byte-order mark so spreadsheet apps read the file as UTF-8.
    res.send(`\uFEFF${csv}`);
  });

  router.get('/data.json', async (req, res) => {
    const { body, filename } = await service.fullExport(db, getAuth(req));
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(JSON.stringify(body, null, 2));
  });

  return router;
}
