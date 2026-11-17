import { useEffect, useRef, useState } from 'react';
import { LogOut, Menu, Plus, Settings, X } from 'lucide-react';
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
import { NAV_SECTIONS, type NavItem } from './nav';
import { useDocumentTitle } from '@/lib/document-title';

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'flex h-9 items-center gap-2.5 rounded-control px-2.5 text-[13px] transition-colors duration-150 pointer-coarse:h-11',
    isActive
      ? 'bg-brand-soft font-medium text-brand'
      : 'text-ink-muted hover:bg-sunken hover:text-ink',
  );

function NavItems({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex flex-col gap-4">
      {NAV_SECTIONS.map((section) => (
        <div key={section.title ?? 'main'}>
          {section.title && <p className="px-2.5 pb-1 text-xs text-ink-subtle">{section.title}</p>}
          <ul className="flex flex-col gap-px">
            {section.items.map((item: NavItem) => (
              <li key={item.to}>
                <NavLink to={item.to} end={item.end} className={navLinkClass} onClick={onNavigate}>
                  <item.icon aria-hidden className="size-4" strokeWidth={1.75} />
                  {item.label}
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
  return (
    <div className="flex flex-col gap-px border-t border-line pt-3">
      <NavLink to="/app/settings" className={navLinkClass} onClick={onNavigate}>
        <Settings aria-hidden className="size-4" strokeWidth={1.75} />
        Settings
      </NavLink>
      <div className="flex items-center justify-between gap-2 px-2.5 pt-2">
        <div className="min-w-0">
          <p className="truncate text-[13px] font-medium text-ink">{profile.displayName}</p>
          <p className="truncate text-xs text-ink-muted">
            {profile.isDemo ? 'Demo session' : session.user.email}
          </p>
        </div>
        <Button
          variant="ghost"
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

function NewTransactionButton({ compact }: { compact?: boolean }) {
  const dialog = useTransactionDialog();
  const warm = { onHoverStart: preloadTransactionForm, onFocus: preloadTransactionForm };
  return compact ? (
    <Button
      variant="ghost"
      size="sm"
      aria-label="New transaction"
      onPress={() => dialog.openNew()}
      {...warm}
    >
      <Plus aria-hidden className="size-5" strokeWidth={1.75} />
    </Button>
  ) : (
    <Button
      variant="primary"
      size="sm"
      className="w-full"
      onPress={() => dialog.openNew()}
      {...warm}
    >
      <Plus aria-hidden className="size-4" strokeWidth={2} />
      New transaction
    </Button>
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

/** The signed-in frame: sidebar on wide screens, top bar and drawer on phones. */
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
          <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-line px-3 py-4 lg:flex print:hidden">
            <div className="px-2.5 pb-5">
              <Wordmark />
            </div>
            <div className="pb-5">
              <NewTransactionButton />
            </div>
            <nav aria-label="Main" className="flex flex-1 flex-col justify-between overflow-y-auto">
              <NavItems />
              <AccountBlock />
            </nav>
          </aside>

          <div className="flex min-w-0 flex-1 flex-col">
            <div className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-canvas px-4 py-2.5 lg:hidden print:hidden">
              <Wordmark />
              <div className="flex items-center gap-1">
                <NewTransactionButton compact />
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="Open menu"
                  onPress={() => setDrawerOpen(true)}
                >
                  <Menu aria-hidden className="size-5" strokeWidth={1.75} />
                </Button>
              </div>
            </div>
            {me.profile.isDemo && <DemoBanner />}
            <Outlet />
          </div>
        </div>

        <ModalOverlay
          isOpen={drawerOpen}
          onOpenChange={setDrawerOpen}
          isDismissable
          className="fixed inset-0 z-50 bg-scrim data-entering:animate-fade-in data-exiting:animate-fade-out lg:hidden"
        >
          <Modal className="fixed inset-y-0 left-0 w-72 max-w-[85vw] border-r border-line bg-canvas outline-none data-entering:animate-fade-in">
            <Dialog aria-label="Menu" className="flex h-full flex-col px-3 py-3 outline-none">
              <div className="flex items-center justify-between px-2.5 pb-4">
                <Wordmark />
                <Button
                  variant="ghost"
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

/** Standard page frame: heading row with optional actions, then content. */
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
  return (
    <main
      className={cn(
        'mx-auto w-full px-4 pb-16 pt-6 sm:px-6 lg:pt-8',
        wide ? 'max-w-6xl' : 'max-w-4xl',
        printable && 'print:max-w-none print:p-0',
      )}
    >
      <div
        className={cn(
          'mb-6 flex flex-wrap items-start justify-between gap-3',
          printable && 'print:hidden',
        )}
      >
        <div className="min-w-0">
          <h1 tabIndex={-1} className="text-xl font-semibold tracking-tight text-ink outline-none">
            {title}
          </h1>
          {description && <p className="mt-1 text-ink-muted">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </main>
  );
}
