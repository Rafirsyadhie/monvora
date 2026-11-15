import { useMemo, useState } from 'react';
import type { TransactionDto } from '@monvora/shared';
import { TransactionDialogContext, type TransactionDialogApi } from './transaction-dialog-context';
import { TransactionFormDialog, type TransactionDraft } from './transaction-form';

interface DialogState {
  isOpen: boolean;
  key: number;
  transaction?: TransactionDto;
  draft?: TransactionDraft;
}

export function TransactionDialogProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<DialogState>({ isOpen: false, key: 0 });
  const api = useMemo<TransactionDialogApi>(
    () => ({
      openNew: (draft) => setState((s) => ({ isOpen: true, key: s.key + 1, draft })),
      openEdit: (transaction) => setState((s) => ({ isOpen: true, key: s.key + 1, transaction })),
    }),
    [],
  );
  return (
    <TransactionDialogContext.Provider value={api}>
      {children}
      <TransactionFormDialog
        isOpen={state.isOpen}
        onOpenChange={(isOpen) => setState((s) => ({ ...s, isOpen }))}
        transaction={state.transaction}
        draft={state.draft}
        formKey={state.key}
      />
    </TransactionDialogContext.Provider>
  );
}
