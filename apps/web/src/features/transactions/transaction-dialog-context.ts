import { createContext, useContext } from 'react';
import type { TransactionDto } from '@monvora/shared';
import type { TransactionDraft } from './transaction-form';

export interface TransactionDialogApi {
  /** Opens the form for a new transaction, optionally prefilled. */
  openNew: (draft?: TransactionDraft) => void;
  openEdit: (transaction: TransactionDto) => void;
}

export const TransactionDialogContext = createContext<TransactionDialogApi | null>(null);

/** The one transaction form in the app shell; any page can open it. */
export function useTransactionDialog(): TransactionDialogApi {
  const value = useContext(TransactionDialogContext);
  if (!value) throw new Error('useTransactionDialog must be used inside the app shell');
  return value;
}
