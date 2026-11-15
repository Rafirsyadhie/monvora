import { z } from 'zod';

/**
 * Zod's faster parser compiles validators with `new Function`, which the
 * production Content-Security-Policy forbids (no 'unsafe-eval'). Jitless mode
 * skips that attempt entirely. Imported first in main.tsx.
 */
z.config({ jitless: true });
