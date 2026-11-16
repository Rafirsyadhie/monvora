import type { QueryClient } from '@tanstack/react-query';

/**
 * Anything that changes money (an account, a transaction, a budget, a
 * category) can change totals elsewhere, so every financial view refetches.
 * Cheap at personal-finance scale, and never shows stale balances.
 */
export function invalidateFinance(queryClient: QueryClient) {
  return queryClient.invalidateQueries({
    predicate: (query) =>
      [
        'accounts',
        'account',
        'transactions',
        'transaction',
        'categories',
        'budgets',
        'budget',
        'overview',
        'recurring',
        'recurring-rule',
        'debts',
        'debt',
        'goals',
        'goal',
        'net-worth',
        'analytics',
        'calendar',
        'report',
        'insights',
        'imports',
        'assets',
        'asset',
        'me',
      ].includes(String(query.queryKey[0])),
  });
}
