import { useState, type FormEvent } from 'react';
import { RotateCw } from 'lucide-react';
import {
  createTransactionSchema,
  type AccountDto,
  type CategoryDto,
  type TransactionDto,
  type TransactionType,
} from '@monvora/shared';
import { AmountInput } from '@/components/money/amount-input';
import { RateNote } from '@/components/money/converted';
import { Button, TextLink } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/choice';
import { ComboBox } from '@/components/ui/combobox';
import { DateField } from '@/components/ui/date-field';
import { InlineAlert, Skeleton } from '@/components/ui/feedback';
import { TextAreaField, TextField } from '@/components/ui/field';
import { DialogActions, FormDialog } from '@/components/ui/form-dialog';
import { Select, SelectItem } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { ValidatedForm } from '@/components/ui/validated-form';
import { ApiError, fieldErrorsFrom } from '@/lib/api';
import { useFormErrors } from '@/lib/use-form-errors';
import { useAccounts } from '../accounts/api';
import { useCategories } from '../categories/api';
import { categoryOptions } from '../categories/category-options';
import { useFormat } from '../me/api';
import { useCreateTransaction, useRateQuote, useUpdateTransaction } from './api';

/** Prefilled values for a new transaction (from an account page, or "Duplicate"). */
export interface TransactionDraft {
  type?: TransactionType;
  accountId?: string;
  counterAccountId?: string;
  categoryId?: string;
  amount?: string;
  occurredOn?: string;
  description?: string;
  notes?: string | null;
}

export const TYPE_OPTIONS = [
  { id: 'expense', label: 'Expense' },
  { id: 'income', label: 'Income' },
  { id: 'transfer', label: 'Transfer' },
] as const;

const ADDED: Record<TransactionType, string> = {
  expense: 'Expense added.',
  income: 'Income added.',
  transfer: 'Transfer added.',
};

/** Create or edit a transaction. One form for all three types. */
export function TransactionFormDialog({
  isOpen,
  onOpenChange,
  transaction,
  draft,
  formKey,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  transaction?: TransactionDto;
  draft?: TransactionDraft;
  /** Changes on every open so the form starts fresh. */
  formKey: number;
}) {
  const create = useCreateTransaction();
  const update = useUpdateTransaction();
  return (
    <FormDialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={transaction ? 'Edit transaction' : 'New transaction'}
      isPending={create.isPending || update.isPending}
    >
      <TransactionFormLoader
        key={formKey}
        transaction={transaction}
        draft={draft}
        create={create}
        update={update}
        onDone={() => onOpenChange(false)}
      />
    </FormDialog>
  );
}

interface FormProps {
  transaction?: TransactionDto;
  draft?: TransactionDraft;
  create: ReturnType<typeof useCreateTransaction>;
  update: ReturnType<typeof useUpdateTransaction>;
  onDone: () => void;
}

function TransactionFormLoader(props: FormProps) {
  const accounts = useAccounts({ includeArchived: true });
  const categories = useCategories({ includeArchived: true });
  if (accounts.isPending || categories.isPending) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading form">
        <Skeleton className="h-8 w-60" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
        <Skeleton className="h-14" />
        <Skeleton className="h-14" />
      </div>
    );
  }
  if (accounts.isError || categories.isError) {
    return (
      <InlineAlert
        tone="danger"
        title="Couldn’t load your accounts and categories"
        action={
          <Button
            size="sm"
            variant="secondary"
            onPress={() => {
              void accounts.refetch();
              void categories.refetch();
            }}
          >
            <RotateCw aria-hidden className="size-3.5" strokeWidth={2} />
            Retry
          </Button>
        }
      >
        {(accounts.error ?? categories.error)?.message}
      </InlineAlert>
    );
  }
  return (
    <TransactionForm {...props} accounts={accounts.data.accounts} categories={categories.data} />
  );
}

function TransactionForm({
  transaction,
  draft = {},
  create,
  update,
  onDone,
  accounts,
  categories,
}: FormProps & { accounts: AccountDto[]; categories: CategoryDto[] }) {
  const fmt = useFormat();
  const toast = useToast();
  const { formRef, errors, setErrors, onFieldInput, clearError } = useFormErrors();
  const [failure, setFailure] = useState<string | null>(null);

  // Archived accounts and categories stay selectable only for the row that already uses them.
  const keepAccounts = [transaction?.account.id, transaction?.counterAccount?.id];
  const accountChoices = accounts.filter((a) => !a.archivedAt || keepAccounts.includes(a.id));
  const isChoice = (id: string | undefined) =>
    Boolean(id && accountChoices.some((a) => a.id === id));
  const firstActive = accountChoices.find((a) => !a.archivedAt)?.id ?? '';

  const [type, setType] = useState<TransactionType>(transaction?.type ?? draft.type ?? 'expense');
  const [amount, setAmount] = useState(transaction?.amount ?? draft.amount ?? '');
  const [occurredOn, setOccurredOn] = useState(
    transaction?.occurredOn ?? draft.occurredOn ?? fmt.today,
  );
  const [accountId, setAccountId] = useState(
    transaction?.account.id ?? (isChoice(draft.accountId) ? draft.accountId! : firstActive),
  );
  const [counterAccountId, setCounterAccountId] = useState(
    transaction?.counterAccount?.id ??
      (isChoice(draft.counterAccountId) ? draft.counterAccountId! : ''),
  );
  // A draft (e.g. a duplicate) can't start on an archived category.
  const draftCategoryActive = categories.some((c) => c.id === draft.categoryId && !c.archivedAt);
  const initialCategory =
    transaction?.category?.id ?? (draftCategoryActive ? draft.categoryId! : '');
  const initialType = transaction?.type ?? draft.type ?? 'expense';
  // Remembered per kind, so flipping Expense → Income → Expense keeps the choice.
  const [categoryByKind, setCategoryByKind] = useState<Record<'income' | 'expense', string>>({
    income: initialType === 'income' ? initialCategory : '',
    expense: initialType === 'expense' ? initialCategory : '',
  });
  const [description, setDescription] = useState(
    transaction?.description ?? draft.description ?? '',
  );
  const [notes, setNotes] = useState(transaction?.notes ?? draft.notes ?? '');

  const isTransfer = type === 'transfer';
  const categoryId = isTransfer ? '' : categoryByKind[type];
  const options = isTransfer
    ? []
    : categoryOptions(categories, type, [transaction?.category?.id]).map((o) => ({
        id: o.id,
        label: o.archived ? `${o.label} (archived)` : o.label,
      }));
  const counterChoices = accountChoices.filter((a) => a.id !== accountId);
  const pending = create.isPending || update.isPending;

  // Currencies: amounts are entered in the account's currency. Across
  // currencies, a transfer also records what arrived.
  const accountCurrency = accountChoices.find((a) => a.id === accountId)?.currency ?? fmt.currency;
  const counterCurrency = accountChoices.find((a) => a.id === counterAccountId)?.currency ?? null;
  const crossCurrency =
    isTransfer && counterCurrency !== null && counterCurrency !== accountCurrency;
  const [counterAmount, setCounterAmount] = useState(
    transaction?.counterCurrency && transaction.counterCurrency !== transaction.currency
      ? (transaction.counterAmount ?? '')
      : '',
  );
  // The rate recorded with a transaction is kept unless its date or currency changes.
  const keepsRate = Boolean(
    transaction?.fxSource === 'ecb' &&
    transaction.fxRate &&
    transaction.fxRateDate &&
    transaction.currency === accountCurrency &&
    transaction.occurredOn === occurredOn,
  );
  const baseQuote = useRateQuote(
    accountCurrency,
    fmt.currency,
    occurredOn,
    accountCurrency !== fmt.currency && !keepsRate,
  );
  const transferQuote = useRateQuote(
    accountCurrency,
    counterCurrency ?? accountCurrency,
    occurredOn,
    crossCurrency,
  );
  const rateNoteProps = { locale: fmt.locale, dateLocale: fmt.dateLocale };

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setFailure(null);
    const missing: Record<string, string> = {};
    if (!amount) missing.amount = 'Enter an amount greater than zero.';
    if (!accountId) missing.accountId = 'Choose an account.';
    if (isTransfer && !counterAccountId) {
      missing.counterAccountId = 'Choose the account the money goes to.';
    }
    if (!isTransfer && !categoryId) missing.categoryId = 'Choose a category.';
    if (crossCurrency && !counterAmount) {
      missing.counterAmount = `Enter the amount received in ${counterCurrency}.`;
    }
    if (Object.keys(missing).length > 0) {
      setErrors(missing);
      return;
    }
    const common = {
      accountId,
      amount,
      occurredOn,
      description: description.trim(),
      notes: notes.trim() || null,
    };
    const parsed = createTransactionSchema.safeParse(
      isTransfer
        ? { type, counterAccountId, ...(crossCurrency ? { counterAmount } : {}), ...common }
        : { type, categoryId, ...common },
    );
    if (!parsed.success) {
      const found: Record<string, string> = {};
      for (const issue of parsed.error.issues) found[String(issue.path[0])] ??= issue.message;
      setErrors(found);
      return;
    }
    try {
      if (transaction) {
        await update.mutateAsync({
          id: transaction.id,
          input: { ...parsed.data, version: transaction.version },
        });
        toast({ message: 'Changes saved.' });
      } else {
        await create.mutateAsync(parsed.data);
        toast({ message: ADDED[parsed.data.type] });
      }
      onDone();
    } catch (error) {
      const found = fieldErrorsFrom(error);
      setErrors(found);
      if (Object.keys(found).length === 0) {
        setFailure(error instanceof ApiError ? error.message : 'Something went wrong.');
      }
    }
  }

  if (accountChoices.length === 0) {
    return (
      <InlineAlert tone="warning" title="Add an account first">
        Transactions are recorded against an account.{' '}
        <TextLink href="/app/accounts">Go to accounts</TextLink>
      </InlineAlert>
    );
  }

  return (
    <ValidatedForm
      formRef={formRef}
      errors={errors}
      onFieldInput={onFieldInput}
      onSubmit={onSubmit}
    >
      <SegmentedControl
        label="Type"
        options={TYPE_OPTIONS}
        value={type}
        onChange={(next) => {
          setType(next as TransactionType);
          clearError('categoryId');
          clearError('counterAccountId');
        }}
        className="self-start"
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <AmountInput
          label="Amount"
          name="amount"
          currency={accountCurrency}
          locale={fmt.locale}
          value={amount}
          onChange={setAmount}
          allowZero={false}
          errorMessage={errors.amount}
          isRequired
          autoFocus
        />
        <DateField
          label="Date"
          name="occurredOn"
          value={occurredOn}
          onChange={setOccurredOn}
          isRequired
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label={isTransfer ? 'From' : 'Account'}
          name="accountId"
          selectedKey={accountId || null}
          onSelectionChange={(key) => {
            if (key == null) return;
            const next = String(key);
            setAccountId(next);
            clearError('accountId');
            if (next === counterAccountId) setCounterAccountId('');
          }}
        >
          {accountChoices.map((a) => (
            <SelectItem key={a.id} id={a.id} textValue={a.name}>
              {a.archivedAt ? `${a.name} (archived)` : a.name}
            </SelectItem>
          ))}
        </Select>
        {isTransfer ? (
          counterChoices.length > 0 ? (
            <Select
              label="To"
              name="counterAccountId"
              placeholder="Choose an account"
              selectedKey={counterAccountId || null}
              onSelectionChange={(key) => {
                if (key == null) return;
                setCounterAccountId(String(key));
                clearError('counterAccountId');
              }}
            >
              {counterChoices.map((a) => (
                <SelectItem key={a.id} id={a.id} textValue={a.name}>
                  {a.archivedAt ? `${a.name} (archived)` : a.name}
                </SelectItem>
              ))}
            </Select>
          ) : (
            <div className="flex flex-col justify-end text-[13px] text-ink-muted">
              <p>
                Transfers move money between two of your accounts.{' '}
                <TextLink href="/app/accounts">Add another account</TextLink>
              </p>
            </div>
          )
        ) : (
          <ComboBox
            key={type}
            label="Category"
            name="categoryId"
            placeholder="Choose a category"
            options={options}
            value={categoryId}
            onChange={(id) => {
              setCategoryByKind((current) => ({ ...current, [type]: id }));
              clearError('categoryId');
            }}
            errorMessage={errors.categoryId}
          />
        )}
      </div>
      {crossCurrency && counterCurrency && (
        <div className="grid gap-4 sm:grid-cols-2">
          <AmountInput
            key={counterCurrency}
            label="Amount received"
            name="counterAmount"
            currency={counterCurrency}
            locale={fmt.locale}
            value={counterAmount}
            onChange={setCounterAmount}
            allowZero={false}
            errorMessage={errors.counterAmount}
            description="What arrived, after the bank’s or wallet’s own rate and fees."
            isRequired
          />
          <p className="flex items-center text-xs text-ink-muted sm:pb-5">
            {transferQuote.data ? (
              <RateNote
                prefix="For reference:"
                rate={transferQuote.data.rate}
                from={accountCurrency}
                to={counterCurrency}
                effectiveDate={transferQuote.data.effectiveDate}
                {...rateNoteProps}
              />
            ) : transferQuote.isError ? (
              'No ECB reference rate is available right now.'
            ) : null}
          </p>
        </div>
      )}
      {accountCurrency !== fmt.currency && (
        <p className="-mt-1 text-xs text-ink-muted" aria-live="polite">
          {keepsRate && transaction?.fxRate && transaction.fxRateDate ? (
            <RateNote
              prefix={`Converted to ${fmt.currency} at`}
              rate={transaction.fxRate}
              from={accountCurrency}
              to={fmt.currency}
              effectiveDate={transaction.fxRateDate}
              {...rateNoteProps}
            />
          ) : baseQuote.data ? (
            <RateNote
              prefix={`Saved in ${fmt.currency} at`}
              rate={baseQuote.data.rate}
              from={accountCurrency}
              to={fmt.currency}
              effectiveDate={baseQuote.data.effectiveDate}
              {...rateNoteProps}
            />
          ) : baseQuote.isError ? (
            `No exchange rate is available right now. It will be saved without a ${fmt.currency} value and converted later.`
          ) : (
            'Looking up the ECB reference rate…'
          )}
        </p>
      )}
      <TextField
        name="description"
        label="Description"
        placeholder={
          isTransfer
            ? 'e.g. Top up wallet'
            : type === 'income'
              ? 'e.g. November salary'
              : 'e.g. Lunch with the team'
        }
        value={description}
        onChange={setDescription}
        maxLength={140}
      />
      <TextAreaField
        name="notes"
        label="Notes"
        placeholder="Optional"
        value={notes}
        onChange={setNotes}
        maxLength={1000}
      />
      {isTransfer && (
        <p className="-mt-1 text-xs text-ink-muted">
          Transfers move money between your own accounts. They don’t count as income or spending.
        </p>
      )}
      {failure && (
        <InlineAlert tone="danger" title="Couldn’t save the transaction">
          {failure}
        </InlineAlert>
      )}
      <DialogActions>
        <Button variant="secondary" onPress={onDone} isDisabled={pending}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" isPending={pending}>
          {transaction ? 'Save changes' : 'Add transaction'}
        </Button>
      </DialogActions>
    </ValidatedForm>
  );
}
