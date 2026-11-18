import { useEffect, useRef, useState } from 'react';
import {
  ChartPie,
  Gauge,
  LogOut,
  Menu,
  Plus,
  ReceiptText,
  Settings,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Dialog, I18nProvider, Modal, ModalOverlay } from 'react-aria-components';
import { useQueryClient } from '@tanstack/react-query';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { Wordmark } from '@/components/brand/wordmark';
import { Button } from '@/components/ui/button';
import { useAuth, useSession } from '@/features/auth/auth-provider';
import { cn } from '@/lib/cn';
import { dateLocaleFor } from '@/lib/dates';
import { setThemePreference, useThemePreference } from '@/lib/theme';
import { useToast } from '@/components/ui/toast';
import { invalidateFinance } from '@/lib/query-keys';
import { DemoBanner } from '../demo/demo-banner';
import { useEndDemo } from '../demo/api';
import { useProfile } from '../me/api';
import { runRecurring } from '../recurring/api';
import {
  preloadTransactionForm,
  TransactionDialogProvider,
} from '../transactions/transaction-dialog';
import { useTransactionDialog } from '../transactions/transaction-dialog-context';
import { NAV_SECTIONS, sectionTitleFor, type NavItem } from './nav';
import { useDocumentTitle } from '@/lib/document-title';

/** A rail link; the active page carries an accent bar on the rail's edge. */
const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'group relative flex h-9 items-center gap-2.5 rounded-control px-2.5 text-[13px] outline-none transition-colors duration-150 pointer-coarse:h-11',
    'focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-rail-accent',
    "before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-rail-accent before:transition-transform before:duration-200 before:ease-out-strong before:content-['']",
    isActive
      ? 'bg-rail-raised font-medium text-rail-ink before:scale-y-100'
      : 'text-rail-muted before:scale-y-0 hover:bg-rail-raised/60 hover:text-rail-ink',
  );

function RailIcon({ icon: Icon, active }: { icon: LucideIcon; active: boolean }) {
  return (
    <Icon
      aria-hidden
      className={cn(
        'size-4 transition-colors duration-150',
        active ? 'text-rail-accent' : 'text-rail-subtle group-hover:text-rail-ink',
      )}
      strokeWidth={1.75}
    />
  );
}

function NavItems({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex flex-col gap-5">
      {NAV_SECTIONS.map((section) => (
        <div key={section.title ?? 'main'}>
          {section.title && (
            <p className="px-2.5 pb-1.5 text-[11px] font-medium uppercase tracking-[0.09em] text-rail-subtle">
              {section.title}
            </p>
          )}
          <ul className="flex flex-col gap-px">
            {section.items.map((item: NavItem) => (
              <li key={item.to}>
                <NavLink to={item.to} end={item.end} className={navLinkClass} onClick={onNavigate}>
                  {({ isActive }) => (
                    <>
                      <RailIcon icon={item.icon} active={isActive} />
                      {item.label}
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function AccountBlock({ onNavigate }: { onNavigate?: () => void }) {
  const { profile } = useProfile();
  const session = useSession();
  const { signOut } = useAuth();
  const endDemo = useEndDemo();
  const [signingOut, setSigningOut] = useState(false);
  const name = profile.displayName ?? '';
  return (
    <div className="flex flex-col gap-px border-t border-rail-line pt-3">
      <NavLink to="/app/settings" className={navLinkClass} onClick={onNavigate}>
        {({ isActive }) => (
          <>
            <RailIcon icon={Settings} active={isActive} />
            Settings
          </>
        )}
      </NavLink>
      <div className="flex items-center justify-between gap-2 px-1.5 pt-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-rail-raised font-display text-[15px] text-rail-accent"
          >
            {name.trim().charAt(0).toUpperCase() || '·'}
          </span>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-medium text-rail-ink">{name}</p>
            <p className="truncate text-xs text-rail-muted">
              {profile.isDemo ? 'Demo session' : session.user.email}
            </p>
          </div>
        </div>
        <Button
          variant="rail-ghost"
          size="sm"
          aria-label={profile.isDemo ? 'Leave demo' : 'Sign out'}
          isPending={signingOut || endDemo.isPending}
          onPress={async () => {
            // Signing out of a demo would strand it; leaving deletes it.
            if (profile.isDemo) return endDemo.mutate('/');
            setSigningOut(true);
            await signOut();
          }}
        >
          <LogOut aria-hidden className="size-4" strokeWidth={1.75} />
        </Button>
      </div>
    </div>
  );
}

const warmForm = { onHoverStart: preloadTransactionForm, onFocus: preloadTransactionForm };

function NewTransactionButton() {
  const dialog = useTransactionDialog();
  return (
    <Button
      variant="rail"
      size="sm"
      className="h-9 w-full"
      onPress={() => dialog.openNew()}
      {...warmForm}
    >
      <Plus aria-hidden className="size-4" strokeWidth={2.25} />
      New transaction
    </Button>
  );
}

const tabClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'relative flex h-14 w-full flex-col items-center justify-center gap-1 text-[11px] font-medium outline-none transition-colors duration-150',
    'focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-brand',
    "before:absolute before:inset-x-5 before:top-0 before:h-0.5 before:rounded-b-full before:bg-brand before:transition-transform before:duration-200 before:ease-out-strong before:content-['']",
    isActive ? 'text-brand before:scale-x-100' : 'text-ink-muted before:scale-x-0',
  );

/** Phones: the places people go most, with a new transaction in the thumb's reach. */
function BottomBar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const dialog = useTransactionDialog();
  const tab = (to: string, label: string, Icon: LucideIcon, end?: boolean) => (
    <li>
      <NavLink to={to} end={end} className={tabClass}>
        <Icon aria-hidden className="size-5" strokeWidth={1.75} />
        {label}
      </NavLink>
    </li>
  );
  return (
    <nav
      aria-label="Quick"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-canvas/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden print:hidden"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {tab('/app', 'Overview', Gauge, true)}
        {tab('/app/transactions', 'Transactions', ReceiptText)}
        <li className="flex items-center justify-center">
          <Button
            variant="primary"
            aria-label="New transaction"
            className="size-12! rounded-full! p-0! shadow-raised"
            onPress={() => dialog.openNew()}
            {...warmForm}
          >
            <Plus aria-hidden className="size-6" strokeWidth={2} />
          </Button>
        </li>
        {tab('/app/budgets', 'Budgets', ChartPie)}
        <li>
          <button
            type="button"
            aria-label="Open menu"
            onClick={onOpenMenu}
            className={tabClass({ isActive: false })}
          >
            <Menu aria-hidden className="size-5" strokeWidth={1.75} />
            Menu
          </button>
        </li>
      </ul>
    </nav>
  );
}

/** Users whose recurring catch-up already ran in this page load. */
const caughtUp = new Set<string>();

/**
 * Records anything that came due while the app was closed (the daily job
 * does the same; both are idempotent, so overlapping runs are harmless).
 */
function RecurringCatchUp() {
  const session = useSession();
  const queryClient = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const userId = session.user.id;
  useEffect(() => {
    if (caughtUp.has(userId)) return;
    caughtUp.add(userId);
    runRecurring()
      .then((result) => {
        if (result.posted + result.pending + result.failed === 0) return;
        void invalidateFinance(queryClient);
        const parts: string[] = [];
        if (result.posted) {
          parts.push(
            `${result.posted} recurring ${result.posted === 1 ? 'transaction' : 'transactions'} recorded`,
          );
        }
        if (result.pending) parts.push(`${result.pending} waiting for you`);
        if (result.failed) parts.push(`${result.failed} couldn’t be recorded`);
        toast({
          tone: result.failed ? 'danger' : 'success',
          message: `${parts.join(' · ')}.`,
          action: { label: 'View', onAction: () => navigate('/app/recurring') },
        });
      })
      .catch(() => caughtUp.delete(userId)); // Try again next load; the daily job also runs.
  }, [userId, queryClient, toast, navigate]);
  return null;
}

/** The signed-in frame: the petrol rail on wide screens; a bottom bar and drawer on phones. */
export function AppShell() {
  const me = useProfile();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();
  const [themePreference] = useThemePreference();
  const syncedTheme = useRef(false);

  // The account's saved theme wins once per session; Settings changes both.
  useEffect(() => {
    if (syncedTheme.current) return;
    syncedTheme.current = true;
    if (me.preferences.theme !== themePreference) setThemePreference(me.preferences.theme);
  }, [me.preferences.theme, themePreference]);

  // Moving focus to the page heading after navigation helps screen readers.
  useEffect(() => {
    document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
  }, [location.pathname]);

  return (
    <I18nProvider locale={dateLocaleFor(me.profile.numberLocale)}>
      <TransactionDialogProvider>
        <RecurringCatchUp />
        {/* First stop for keyboard users: past the sidebar to the page itself. */}
        <a
          href="#main"
          onClick={(e) => {
            e.preventDefault();
            document.querySelector<HTMLElement>('main h1')?.focus();
          }}
          className="fixed left-3 top-3 z-[60] -translate-y-16 rounded-control bg-brand px-3 py-2 text-sm font-medium text-brand-ink outline-none transition-transform focus-visible:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          Skip to content
        </a>
        <div className="flex min-h-dvh bg-canvas">
          {/* The column is painted full height; the rail itself stays in view. */}
          <div className="hidden w-60 shrink-0 bg-rail lg:block print:hidden">
            <aside className="sticky top-0 flex h-dvh flex-col px-3 py-5">
              <div className="px-2 pb-6">
                <Wordmark tone="rail" />
              </div>
              <div className="pb-6">
                <NewTransactionButton />
              </div>
              <nav
                aria-label="Main"
                className="flex flex-1 flex-col justify-between overflow-y-auto"
              >
                <NavItems />
                <AccountBlock />
              </nav>
            </aside>
          </div>

          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex h-12 shrink-0 items-center bg-rail px-4 lg:hidden print:hidden">
              <Wordmark tone="rail" />
            </div>
            {me.profile.isDemo && <DemoBanner />}
            <Outlet />
          </div>
        </div>
        <BottomBar onOpenMenu={() => setDrawerOpen(true)} />

        <ModalOverlay
          isOpen={drawerOpen}
          onOpenChange={setDrawerOpen}
          isDismissable
          className="fixed inset-0 z-50 bg-scrim data-entering:animate-fade-in data-exiting:animate-fade-out lg:hidden"
        >
          <Modal className="fixed inset-y-0 left-0 w-72 max-w-[85vw] bg-rail outline-none data-entering:animate-slide-in-left data-exiting:animate-slide-out-left">
            <Dialog aria-label="Menu" className="flex h-full flex-col px-3 py-3 outline-none">
              <div className="flex items-center justify-between px-2 pb-4">
                <Wordmark tone="rail" />
                <Button
                  variant="rail-ghost"
                  size="sm"
                  aria-label="Close menu"
                  onPress={() => setDrawerOpen(false)}
                >
                  <X aria-hidden className="size-5" strokeWidth={1.75} />
                </Button>
              </div>
              <nav
                aria-label="Main"
                className="flex flex-1 flex-col justify-between overflow-y-auto"
              >
                <NavItems onNavigate={() => setDrawerOpen(false)} />
                <AccountBlock onNavigate={() => setDrawerOpen(false)} />
              </nav>
            </Dialog>
          </Modal>
        </ModalOverlay>
      </TransactionDialogProvider>
    </I18nProvider>
  );
}

/** The main element's frame, shared with detail pages that draw their own heading. */
export const pageMainClass = 'mx-auto w-full px-4 pb-28 pt-6 sm:px-6 lg:pb-16 lg:pt-10';

/** A page title in the display serif. */
export const pageTitleClass =
  'display text-[28px] leading-[1.15] text-ink outline-none sm:text-[34px]';

/** Standard page frame: eyebrow, title, description and actions over ledger rules, then content. */
export function Page({
  title,
  description,
  actions,
  children,
  wide,
  printable,
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  wide?: boolean;
  /** Designed for printing: only the content prints, edge to edge within the page margins. */
  printable?: boolean;
}) {
  useDocumentTitle(title);
  const eyebrow = sectionTitleFor(useLocation().pathname);
  return (
    <main
      className={cn(
        pageMainClass,
        wide ? 'max-w-6xl' : 'max-w-4xl',
        printable && 'print:max-w-none print:p-0',
      )}
    >
      <div className={cn('relative mb-8', printable && 'print:hidden')}>
        <div
          aria-hidden
          className="ledger-lines pointer-events-none absolute -inset-x-4 -top-6 bottom-0 sm:-inset-x-6 lg:-top-10"
        />
        <div className="relative flex animate-page-in flex-wrap items-end justify-between gap-x-4 gap-y-3">
          <div className="min-w-0">
            {eyebrow && (
              <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.09em] text-ink-subtle">
                {eyebrow}
              </p>
            )}
            <h1 tabIndex={-1} className={pageTitleClass}>
              {title}
            </h1>
            {description && <p className="mt-2 max-w-2xl text-ink-muted">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      </div>
      <div className="animate-page-in-late">{children}</div>
    </main>
  );
}
