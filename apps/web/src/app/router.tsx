import { createBrowserRouter, type RouteObject } from 'react-router';
import { RedirectIfSignedIn, RequireAuth } from '@/features/auth/guards';
import { ConfirmPage } from '@/features/auth/pages/confirm';
import { ForgotPasswordPage } from '@/features/auth/pages/forgot-password';
import { ResetPasswordPage } from '@/features/auth/pages/reset-password';
import { SignInPage } from '@/features/auth/pages/sign-in';
import { SignUpPage } from '@/features/auth/pages/sign-up';
import { LandingPage } from '@/features/landing/landing-page';
import { AppShell } from '@/features/shell/app-shell';
import { RequireOnboarding } from '@/features/shell/require-onboarding';
import { NotFoundPage } from './not-found';
import { RootLayout } from './root-layout';

const devRoutes: RouteObject[] = import.meta.env.DEV
  ? [
      {
        path: '/dev/ui',
        lazy: async () => ({ Component: (await import('../dev/ui-sheet')).default }),
      },
    ]
  : [];

export const router = createBrowserRouter([
  {
    Component: RootLayout,
    children: [
      { path: '/', Component: LandingPage },
      {
        Component: RedirectIfSignedIn,
        children: [
          { path: '/sign-in', Component: SignInPage },
          { path: '/sign-up', Component: SignUpPage },
          { path: '/forgot-password', Component: ForgotPasswordPage },
        ],
      },
      { path: '/reset-password', Component: ResetPasswordPage },
      { path: '/auth/confirm', Component: ConfirmPage },
      {
        Component: RequireAuth,
        children: [
          {
            path: '/onboarding',
            lazy: async () => ({
              Component: (await import('@/features/onboarding/onboarding-page')).OnboardingPage,
            }),
          },
          {
            Component: RequireOnboarding,
            children: [
              {
                Component: AppShell,
                children: [
                  {
                    path: '/app',
                    lazy: async () => ({
                      Component: (await import('@/features/overview/overview-page')).OverviewPage,
                    }),
                  },
                  {
                    path: '/app/transactions',
                    lazy: async () => ({
                      Component: (await import('@/features/transactions/transactions-page'))
                        .TransactionsPage,
                    }),
                  },
                  {
                    path: '/app/goals',
                    lazy: async () => ({
                      Component: (await import('@/features/goals/goals-page')).GoalsPage,
                    }),
                  },
                  {
                    path: '/app/goals/:id',
                    lazy: async () => ({
                      Component: (await import('@/features/goals/goal-detail-page')).GoalDetailPage,
                    }),
                  },
                  {
                    path: '/app/calendar',
                    lazy: async () => ({
                      Component: (await import('@/features/calendar/calendar-page')).CalendarPage,
                    }),
                  },
                  {
                    path: '/app/data',
                    lazy: async () => ({
                      Component: (await import('@/features/data/data-page')).DataPage,
                    }),
                  },
                  {
                    path: '/app/reports',
                    lazy: async () => ({
                      Component: (await import('@/features/reports/reports-page')).ReportsPage,
                    }),
                  },
                  {
                    path: '/app/insights',
                    lazy: async () => ({
                      Component: (await import('@/features/insights/insights-page')).InsightsPage,
                    }),
                  },
                  {
                    path: '/app/analytics',
                    lazy: async () => ({
                      Component: (await import('@/features/analytics/analytics-page'))
                        .AnalyticsPage,
                    }),
                  },
                  {
                    path: '/app/net-worth',
                    lazy: async () => ({
                      Component: (await import('@/features/networth/networth-page')).NetWorthPage,
                    }),
                  },
                  {
                    path: '/app/net-worth/assets/:id',
                    lazy: async () => ({
                      Component: (await import('@/features/networth/asset-detail-page'))
                        .AssetDetailPage,
                    }),
                  },
                  {
                    path: '/app/debts',
                    lazy: async () => ({
                      Component: (await import('@/features/debts/debts-page')).DebtsPage,
                    }),
                  },
                  {
                    path: '/app/debts/:id',
                    lazy: async () => ({
                      Component: (await import('@/features/debts/debt-detail-page')).DebtDetailPage,
                    }),
                  },
                  {
                    path: '/app/recurring',
                    lazy: async () => ({
                      Component: (await import('@/features/recurring/recurring-page'))
                        .RecurringPage,
                    }),
                  },
                  {
                    path: '/app/recurring/:id',
                    lazy: async () => ({
                      Component: (await import('@/features/recurring/recurring-detail-page'))
                        .RecurringDetailPage,
                    }),
                  },
                  {
                    path: '/app/accounts',
                    lazy: async () => ({
                      Component: (await import('@/features/accounts/accounts-page')).AccountsPage,
                    }),
                  },
                  {
                    path: '/app/accounts/:id',
                    lazy: async () => ({
                      Component: (await import('@/features/accounts/account-detail-page'))
                        .AccountDetailPage,
                    }),
                  },
                  {
                    path: '/app/budgets',
                    lazy: async () => ({
                      Component: (await import('@/features/budgets/budgets-page')).BudgetsPage,
                    }),
                  },
                  {
                    path: '/app/budgets/:id',
                    lazy: async () => ({
                      Component: (await import('@/features/budgets/budget-detail-page'))
                        .BudgetDetailPage,
                    }),
                  },
                  {
                    path: '/app/settings/categories',
                    lazy: async () => ({
                      Component: (await import('@/features/categories/categories-page'))
                        .CategoriesPage,
                    }),
                  },
                  {
                    path: '/app/settings',
                    lazy: async () => ({
                      Component: (await import('@/features/settings/settings-page')).SettingsPage,
                    }),
                  },
                ],
              },
            ],
          },
        ],
      },
      ...devRoutes,
      { path: '*', Component: NotFoundPage },
    ],
  },
]);
