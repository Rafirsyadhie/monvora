import type { RequestHandler } from 'express';
import type { ApiSuccess, MeResponse } from '@monvora/shared';
import type { AppDatabase } from '../../db/client.js';
import { getAuth } from '../../http/middleware.js';
import * as service from './me.service.js';

export function getMeHandler(db: AppDatabase): RequestHandler {
  return async (req, res) => {
    const data = await service.getMe(db, getAuth(req));
    const body: ApiSuccess<MeResponse> = { data };
    res.json(body);
  };
}
