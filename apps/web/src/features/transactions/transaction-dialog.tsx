import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import type { TransactionDto } from '@monvora/shared';
import { TransactionDialogContext, type TransactionDialogApi } from './transaction-dialog-context';
import type { TransactionDraft } from './transaction-form';

/*
 * The form (date field, selects, validation) is about a quarter of the app's
 * code, but it's only needed once someone opens it. It loads when the pointer
 * or focus reaches a "New transaction" button, or a few seconds after the
 * page has settled; loading it straight away would compete with the page's
 * own data on a slow connection.
 */
const loadForm = () => import('./transaction-form');

/** Start loading the form early (hover or focus on a button that opens it). */
export function preloadTransactionForm() {
  void loadForm();
}
const TransactionFormDialog = lazy(async () => ({
  default: (await loadForm()).TransactionFormDialog,
}));

function whenIdle(task: () => void) {
  if ('requestIdleCallback' in window) {
    const id = window.requestIdleCallback(task, { timeout: 4000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = setTimeout(task, 1500);
  return () => clearTimeout(id);
}

interface DialogState {
  isOpen: boolean;
  /** Mounted once it has been opened, so closing can animate. */
  used: boolean;
  key: number;
  transaction?: TransactionDto;
  draft?: TransactionDraft;
}

export function TransactionDialogProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<DialogState>({ isOpen: false, used: false, key: 0 });
  const api = useMemo<TransactionDialogApi>(
    () => ({
      openNew: (draft) => setState((s) => ({ isOpen: true, used: true, key: s.key + 1, draft })),
      openEdit: (transaction) =>
        setState((s) => ({ isOpen: true, used: true, key: s.key + 1, transaction })),
    }),
    [],
  );
  useEffect(() => {
    let cancelIdle = () => {};
    const timer = setTimeout(() => {
      cancelIdle = whenIdle(preloadTransactionForm);
    }, 5000);
    return () => {
      clearTimeout(timer);
      cancelIdle();
    };
  }, []);
  return (
    <TransactionDialogContext.Provider value={api}>
      {children}
      {state.used && (
        <Suspense fallback={null}>
          <TransactionFormDialog
            isOpen={state.isOpen}
            onOpenChange={(isOpen) => setState((s) => ({ ...s, isOpen }))}
            transaction={state.transaction}
            draft={state.draft}
            formKey={state.key}
          />
        </Suspense>
      )}
    </TransactionDialogContext.Provider>
  );
}
