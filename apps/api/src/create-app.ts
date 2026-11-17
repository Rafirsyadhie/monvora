import express, { type Express } from 'express';
import type { TokenVerifier } from './auth/types.js';
import type { AppDatabase } from './db/client.js';
import { consoleLogger, type Logger } from './http/logger.js';
import {
  corsPolicy,
  errorHandler,
  notFound,
  requestId,
  requireAuth,
  securityHeaders,
  userRequestLimit,
} from './http/middleware.js';
import { accountRoutes } from './modules/accounts/accounts.routes.js';
import { categoryRoutes } from './modules/categories/categories.routes.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { meRoutes } from './modules/me/me.routes.js';
import { budgetRoutes } from './modules/budgets/budgets.routes.js';
import type { RateProvider } from './modules/exchange-rates/rate-provider.js';
import { exchangeRateRoutes } from './modules/exchange-rates/rates.routes.js';
import { createRateService } from './modules/exchange-rates/rates.service.js';
import { cronRoutes } from './modules/cron/cron.routes.js';
import { debtRoutes } from './modules/debts/debts.routes.js';
import { demoRoutes } from './modules/demo/demo.routes.js';
import { goalRoutes } from './modules/goals/goals.routes.js';
import { analyticsRoutes } from './modules/analytics/analytics.routes.js';
import { calendarRoutes } from './modules/calendar/calendar.routes.js';
import { reportRoutes } from './modules/reports/reports.routes.js';
import { importRoutes } from './modules/imports/imports.routes.js';
import { exportRoutes } from './modules/export/export.routes.js';
import { insightRoutes } from './modules/insights/insights.routes.js';
import { assetRoutes, netWorthRoutes } from './modules/networth/networth.routes.js';
import { recurringRoutes } from './modules/recurring/recurring.routes.js';
import { onboardingRoutes } from './modules/onboarding/onboarding.routes.js';
import { overviewRoutes } from './modules/overview/overview.routes.js';
import { transactionRoutes } from './modules/transactions/transactions.routes.js';

export interface AppDeps {
  db: AppDatabase;
  verifyToken: TokenVerifier;
  corsOrigins: readonly string[];
  /** ECB reference rates: Frankfurter in production, a fixed fake in tests. */
  rateProvider: RateProvider;
  /** Shared secret Vercel Cron sends; without it the daily job is disabled. */
  cronSecret?: string;
  /** New demos per network per hour (default 5); end-to-end tests raise it. */
  demoPerHour?: number;
  logger?: Logger;
}

/** Builds the Express app. Dependencies are injected so tests use PGlite and local keys. */
export function createApp(deps: AppDeps): Express {
  const logger = deps.logger ?? consoleLogger;
  const app = express();
  app.disable('x-powered-by');

  app.use(requestId);
  app.use(securityHeaders);
  app.use(corsPolicy(deps.corsOrigins));
  // CSV imports send the parsed file (up to 2,000 rows); everything else stays small.
  const json = express.json({ limit: '100kb' });
  const importJson = express.json({ limit: '3mb' });
  app.use((req, res, next) =>
    (req.path.startsWith('/api/imports') ? importJson : json)(req, res, next),
  );

  const verified = requireAuth(deps.verifyToken);
  const perUser = userRequestLimit();
  const auth = [verified, perUser];
  const rates = createRateService(deps.db, deps.rateProvider, {
    log: (message) => logger.info(message),
  });
  const api = express.Router();
  api.use('/health', healthRoutes());
  api.use('/cron', cronRoutes(deps.db, rates, deps.cronSecret, logger));
  api.use('/me', auth, meRoutes(deps.db));
  api.use('/onboarding', auth, onboardingRoutes(deps.db));
  api.use('/demo', auth, demoRoutes(deps.db, rates, logger, deps.demoPerHour));
  api.use('/accounts', auth, accountRoutes(deps.db, rates));
  api.use('/categories', auth, categoryRoutes(deps.db));
  api.use('/transactions', auth, transactionRoutes(deps.db, rates));
  api.use('/budgets', auth, budgetRoutes(deps.db));
  api.use('/recurring', auth, recurringRoutes(deps.db, rates));
  api.use('/debts', auth, debtRoutes(deps.db, rates));
  api.use('/goals', auth, goalRoutes(deps.db, rates));
  api.use('/assets', auth, assetRoutes(deps.db, rates));
  api.use('/net-worth', auth, netWorthRoutes(deps.db, rates));
  api.use('/analytics', auth, analyticsRoutes(deps.db));
  api.use('/calendar', auth, calendarRoutes(deps.db));
  api.use('/reports', auth, reportRoutes(deps.db, rates));
  api.use('/imports', auth, importRoutes(deps.db, rates));
  api.use('/export', auth, exportRoutes(deps.db));
  api.use('/insights', auth, insightRoutes(deps.db, rates));
  api.use('/overview', auth, overviewRoutes(deps.db, rates));
  api.use('/exchange-rates', auth, exchangeRateRoutes(deps.db, rates));
  app.use('/api', api);

  app.use(notFound);
  app.use(errorHandler(logger));
  return app;
}
