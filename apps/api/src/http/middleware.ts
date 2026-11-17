import { randomUUID } from 'node:crypto';
import cors, { type CorsOptions } from 'cors';
import type { ErrorRequestHandler, Request, RequestHandler } from 'express';
import { ZodError, type ZodType } from 'zod';
import type { ApiErrorBody } from '@monvora/shared';
import type { AuthContext, TokenVerifier } from '../auth/types.js';
import { AppError, pgErrorCode } from './errors.js';
import { serializeError, type Logger } from './logger.js';

export const requestId: RequestHandler = (req, res, next) => {
  const incoming = req.get('x-vercel-id');
  req.requestId = incoming && incoming.length <= 128 ? incoming : randomUUID();
  res.setHeader('X-Request-Id', req.requestId);
  next();
};

/** Financial responses must never be cached by browsers or intermediaries. */
export const securityHeaders: RequestHandler = (_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
  next();
};

/** Only listed browser origins may call the API. Requests without an Origin (cron, curl) pass. */
export function corsPolicy(allowedOrigins: readonly string[]): RequestHandler {
  const allowed = new Set(allowedOrigins);
  const options: CorsOptions = {
    origin: (origin, callback) => callback(null, !origin || allowed.has(origin)),
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
    allowedHeaders: ['Authorization', 'Content-Type'],
    // Content-Disposition carries a download's file name (CSV and JSON exports).
    exposedHeaders: ['X-Request-Id', 'Content-Disposition'],
    credentials: false,
    maxAge: 600,
  };
  return cors(options);
}

const BEARER = /^Bearer ([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+)$/;

export function requireAuth(verify: TokenVerifier): RequestHandler {
  return async (req, _res, next) => {
    const match = BEARER.exec(req.get('authorization') ?? '');
    if (!match?.[1]) {
      throw new AppError('UNAUTHENTICATED', 'Sign in to continue.');
    }
    req.auth = await verify(match[1]);
    next();
  };
}

export function getAuth(req: Request): AuthContext {
  if (!req.auth) throw new Error('requireAuth middleware is missing on this route');
  return req.auth;
}

/** Validates untrusted input; failures become 400 VALIDATION_ERROR responses. */
export function parseInput<T>(schema: ZodType<T>, input: unknown): T {
  return schema.parse(input);
}

export const notFound: RequestHandler = (_req, _res, next) => {
  next(new AppError('NOT_FOUND', 'No such endpoint.'));
};

function toAppError(err: unknown): AppError | undefined {
  if (err instanceof AppError) return err;
  if (err instanceof ZodError) {
    return new AppError(
      'VALIDATION_ERROR',
      'Some fields are invalid.',
      err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  const bodyErr = err as { type?: string } | undefined;
  if (bodyErr?.type === 'entity.parse.failed') {
    return new AppError('VALIDATION_ERROR', 'Request body is not valid JSON.');
  }
  if (bodyErr?.type === 'entity.too.large') {
    return new AppError('PAYLOAD_TOO_LARGE', 'Request body is too large.');
  }
  // Database guards that should normally be caught earlier by validation.
  switch (pgErrorCode(err)) {
    case '23505':
      return new AppError('CONFLICT', 'That conflicts with an existing record.');
    case '23503':
    case '23514':
    case '22P02':
      return new AppError('VALIDATION_ERROR', 'The request references invalid data.');
    case '42501':
      return new AppError('FORBIDDEN', 'You do not have access to that record.');
    default:
      return undefined;
  }
}

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (err, req, res, _next) => {
    let appError = toAppError(err);
    if (!appError) {
      logger.error('Unhandled error', {
        requestId: req.requestId,
        method: req.method,
        path: req.path,
        error: serializeError(err),
      });
      appError = new AppError('INTERNAL_ERROR', 'Something went wrong on our side.');
    } else if (appError.status >= 500) {
      logger.error(appError.message, { requestId: req.requestId, code: appError.code });
    }

    const body: ApiErrorBody = {
      error: {
        code: appError.code,
        message: appError.message,
        ...(appError.details === undefined ? {} : { details: appError.details }),
        requestId: req.requestId,
      },
    };
    const retryAfter = (appError.details as { retryAfter?: unknown } | undefined)?.retryAfter;
    if (appError.code === 'RATE_LIMITED' && typeof retryAfter === 'number') {
      res.set('Retry-After', String(retryAfter));
    }
    res.status(appError.status).json(body);
  };
}

/**
 * A generous per-user ceiling on API requests, kept in memory per server
 * instance: it stops a runaway client loop, not a determined attacker
 * (Supabase limits sign-ins; limits that must hold everywhere live in the
 * database, see modules/rate-limits). Normal use is a few requests a page.
 */
export function userRequestLimit(limit = 600, windowMs = 60_000): RequestHandler {
  const windows = new Map<string, { start: number; hits: number }>();
  return (req, _res, next) => {
    const now = Date.now();
    const user = getAuth(req).userId;
    let entry = windows.get(user);
    if (!entry || now - entry.start >= windowMs) {
      entry = { start: now, hits: 0 };
      windows.set(user, entry);
      // Forget idle users so the map can't grow without bound.
      if (windows.size > 10_000) {
        for (const [key, value] of windows) if (now - value.start >= windowMs) windows.delete(key);
      }
    }
    entry.hits += 1;
    if (entry.hits > limit) {
      const retryAfter = Math.ceil((entry.start + windowMs - now) / 1000);
      throw new AppError('RATE_LIMITED', 'Too many requests. Wait a moment and try again.', {
        retryAfter,
      });
    }
    next();
  };
}
