import { Router } from 'express';

/** Liveness only: no database access, safe to call unauthenticated. */
export function healthRoutes(): Router {
  const router = Router();
  router.get('/', (_req, res) => {
    res.json({ data: { status: 'ok' } });
  });
  return router;
}
