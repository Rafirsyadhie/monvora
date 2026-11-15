import type { AuthContext } from '../auth/types.js';

declare module 'express-serve-static-core' {
  interface Request {
    /** Set by the request-id middleware on every request. */
    requestId: string;
    /** Set by `requireAuth` on protected routes. */
    auth?: AuthContext;
  }
}

export {};
