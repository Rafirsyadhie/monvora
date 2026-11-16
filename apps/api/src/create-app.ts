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
} from './http/middleware.js';
import { accountRoutes } from './modules/accounts/accounts.routes.js';
import { categoryRoutes } from './modules/categories/categories.routes.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { meRoutes } from './modules/me/me.routes.js';
import { budgetRoutes } from './modules/budgets/budgets.routes.js';
import type { RateProvider } from './modules/exchange-rates/rate-provider.js';
import { exchangeRateRoutes } from './modules/exchange-rates/rates.routes.js';
import { createRateService } from './modules/exchange-rates/rates.service.js';
import { onboardingRoutes } from './modules/onboarding/onboarding.routes.js';
import { overviewRoutes } from './modules/overview/overview.routes.js';
import { transactionRoutes } from './modules/transactions/transactions.routes.js';

export interface AppDeps {
  db: AppDatabase;
  verifyToken: TokenVerifier;
  corsOrigins: readonly string[];
  /** ECB reference rates: Frankfurter in production, a fixed fake in tests. */
  rateProvider: RateProvider;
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
  app.use(express.json({ limit: '100kb' }));

  const auth = requireAuth(deps.verifyToken);
  const rates = createRateService(deps.db, deps.rateProvider, {
    log: (message) => logger.info(message),
  });
  const api = express.Router();
  api.use('/health', healthRoutes());
  api.use('/me', auth, meRoutes(deps.db));
  api.use('/onboarding', auth, onboardingRoutes(deps.db));
  api.use('/accounts', auth, accountRoutes(deps.db, rates));
  api.use('/categories', auth, categoryRoutes(deps.db));
  api.use('/transactions', auth, transactionRoutes(deps.db, rates));
  api.use('/budgets', auth, budgetRoutes(deps.db));
  api.use('/overview', auth, overviewRoutes(deps.db, rates));
  api.use('/exchange-rates', auth, exchangeRateRoutes(deps.db, rates));
  app.use('/api', api);

  app.use(notFound);
  app.use(errorHandler(logger));
  return app;
}
