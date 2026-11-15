import type { RequestHandler } from 'express';
import { updateMeSchema, type ApiSuccess, type MeResponse } from '@monvora/shared';
import type { AppDatabase } from '../../db/client.js';
import { getAuth, parseInput } from '../../http/middleware.js';
import * as service from './me.service.js';

export function getMeHandler(db: AppDatabase): RequestHandler {
  return async (req, res) => {
    const data = await service.getMe(db, getAuth(req));
    const body: ApiSuccess<MeResponse> = { data };
    res.json(body);
  };
}

export function updateMeHandler(db: AppDatabase): RequestHandler {
  return async (req, res) => {
    const input = parseInput(updateMeSchema, req.body);
    const data = await service.updateMe(db, getAuth(req), input);
    const body: ApiSuccess<MeResponse> = { data };
    res.json(body);
  };
}
