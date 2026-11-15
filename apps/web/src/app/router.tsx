import { createBrowserRouter, type RouteObject } from 'react-router';
import { HoldingPage } from './holding-page';

const devRoutes: RouteObject[] = import.meta.env.DEV
  ? [
      {
        path: '/dev/ui',
        lazy: async () => ({ Component: (await import('../dev/ui-sheet')).default }),
      },
    ]
  : [];

export const router = createBrowserRouter([
  { path: '/', Component: HoldingPage },
  ...devRoutes,
  { path: '*', Component: HoldingPage },
]);
