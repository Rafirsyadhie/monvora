import { useState, type FormEvent } from 'react';
import { RotateCw } from 'lucide-react';
import {
  FREQUENCY_LABELS,
  RECURRENCE_FREQUENCIES,
  createRecurringSchema,
  type AccountDto,
  type CategoryDto,
  type RecurrenceFrequency,
  type RecurringDetail,
  type TransactionType,
} from '@monvora/shared';
import { AmountInput } from '@/components/money/amount-input';
import { Button, TextLink } from '@/components/ui/button';
import { Checkbox, SegmentedControl, Switch } from '@/components/ui/choice';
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
import { TYPE_OPTIONS } from '../transactions/transaction-form';
import { useCreateRecurring, useUpdateRecurring } from './api';
import { scheduleText } from './schedule-text';

export function RecurringFormDialog({
  isOpen,
  onOpenChange,
  rule,
  onSaved,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  rule?: RecurringDetail;
  onSaved?: (rule: RecurringDetail) => void;
}) {
  const create = useCreateRecurring();
  const update = useUpdateRecurring();
  return (
    <FormDialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={rule ? 'Edit recurring transaction' : 'New recurring transaction'}
      description={rule ? undefined : 'Salary, rent, subscriptions: recorded for you on schedule.'}
      isPending={create.isPending || update.isPending}
      wide
    >
      <Loader
        key={rule?.id ?? 'new'}
        rule={rule}
        create={create}
        update={update}
        onSaved={onSaved}
        onDone={() => onOpenChange(false)}
      />
    </FormDialog>
  );
}

interface FormProps {
  rule?: RecurringDetail;
  create: ReturnType<typeof useCreateRecurring>;
  update: ReturnType<typeof useUpdateRecurring>;
  onSaved?: (rule: RecurringDetail) => void;
  onDone: () => void;
}

function Loader(props: FormProps) {
  const accounts = useAccounts({ includeArchived: true });
  const categories = useCategories({ includeArchived: true });
  if (accounts.isPending || categories.isPending) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading form">
        <Skeleton className="h-8 w-60" />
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
    <RecurringForm {...props} accounts={accounts.data.accounts} categories={categories.data} />
  );
}

function RecurringForm({
  rule,
  create,
  update,
  onSaved,
  onDone,
  accounts,
  categories,
}: FormProps & { accounts: AccountDto[]; categories: CategoryDto[] }) {
  const fmt = useFormat();
  const toast = useToast();
  const { formRef, errors, setErrors, onFieldInput, clearError } = useFormErrors();
  const [failure, setFailure] = useState<string | null>(null);

  const keep = [rule?.account.id, rule?.counterAccount?.id];
  const choices = accounts.filter((a) => !a.archivedAt || keep.includes(a.id));
  const firstActive = choices.find((a) => !a.archivedAt)?.id ?? '';

  const [type, setType] = useState<TransactionType>(rule?.type ?? 'expense');
  const [amount, setAmount] = useState(rule?.amount ?? '');
  const [accountId, setAccountId] = useState(rule?.account.id ?? firstActive);
  const [counterAccountId, setCounterAccountId] = useState(rule?.counterAccount?.id ?? '');
  const [counterAmount, setCounterAmount] = useState(rule?.counterAmount ?? '');
  const [categoryByKind, setCategoryByKind] = useState<Record<'income' | 'expense', string>>({
    income: rule?.type === 'income' ? (rule.category?.id ?? '') : '',
    expense: rule?.type === 'expense' ? (rule.category?.id ?? '') : '',
  });
  const [description, setDescription] = useState(rule?.description ?? '');
  const [notes, setNotes] = useState(rule?.notes ?? '');
  const [frequency, setFrequency] = useState<RecurrenceFrequency>(rule?.frequency ?? 'monthly');
  const [every, setEvery] = useState(String(rule?.interval ?? 1));
  const [startDate, setStartDate] = useState(rule?.startDate ?? fmt.today);
  const [hasEnd, setHasEnd] = useState(Boolean(rule?.endDate));
  const [endDate, setEndDate] = useState(rule?.endDate ?? '');
  const [confirmFirst, setConfirmFirst] = useState(rule?.confirmFirst ?? false);

  const isTransfer = type === 'transfer';
  const categoryId = isTransfer ? '' : categoryByKind[type];
  const options = isTransfer
    ? []
    : categoryOptions(categories, type, [rule?.category?.id]).map((o) => ({
        id: o.id,
        label: o.archived ? `${o.label} (archived)` : o.label,
      }));
  const accountCurrency = choices.find((a) => a.id === accountId)?.currency ?? fmt.currency;
  const counterCurrency = choices.find((a) => a.id === counterAccountId)?.currency ?? null;
  const crossCurrency =
    isTransfer && counterCurrency !== null && counterCurrency !== accountCurrency;
  const everyNumber = Number(every);
  const unit = FREQUENCY_LABELS[frequency];
  const pending = create.isPending || update.isPending;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setFailure(null);
    const missing: Record<string, string> = {};
    if (!amount) missing.amount = 'Enter an amount greater than zero.';
    if (isTransfer && !counterAccountId)
      missing.counterAccountId = 'Choose the account the money goes to.';
    if (!isTransfer && !categoryId) missing.categoryId = 'Choose a category.';
    if (crossCurrency && !counterAmount)
      missing.counterAmount = `Enter the amount received in ${counterCurrency}.`;
    if (!Number.isInteger(everyNumber) || everyNumber < 1 || everyNumber > 99) {
      missing.interval = 'Use a whole number from 1 to 99.';
    }
    if (hasEnd && !endDate) missing.endDate = 'Choose an end date, or untick “Ends on a date”.';
    if (Object.keys(missing).length > 0) {
      setErrors(missing);
      return;
    }
    const common = {
      accountId,
      amount,
      description: description.trim(),
      notes: notes.trim() || null,
      frequency,
      interval: everyNumber,
      startDate,
      endDate: hasEnd ? endDate : null,
      confirmFirst,
    };
    const parsed = createRecurringSchema.safeParse(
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
      const saved = rule
        ? await update.mutateAsync({
            id: rule.id,
            input: { ...parsed.data, version: rule.version },
          })
        : await create.mutateAsync(parsed.data);
      const posted =
        saved.occurrences.filter((o) => o.status === 'posted').length -
        (rule ? rule.occurrences.filter((o) => o.status === 'posted').length : 0);
      toast({
        message: rule
          ? 'Changes saved.'
          : posted > 0
            ? `Saved. ${posted} ${posted === 1 ? 'date' : 'dates'} up to today recorded.`
            : 'Recurring transaction saved.',
      });
      onSaved?.(saved);
      onDone();
    } catch (error) {
      const found = fieldErrorsFrom(error);
      setErrors(found);
      if (Object.keys(found).length === 0) {
        setFailure(error instanceof ApiError ? error.message : 'Something went wrong.');
      }
    }
  }

  if (choices.length === 0) {
    return (
      <InlineAlert tone="warning" title="Add an account first">
        Recurring transactions are recorded against an account.{' '}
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
          description={
            confirmFirst ? 'An estimate is fine; you confirm the real amount each time.' : undefined
          }
          isRequired
          autoFocus
        />
        <TextField
          name="description"
          label="Description"
          placeholder={
            isTransfer ? 'e.g. Monthly savings' : type === 'income' ? 'e.g. Salary' : 'e.g. Netflix'
          }
          value={description}
          onChange={setDescription}
          maxLength={140}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label={isTransfer ? 'From' : 'Account'}
          name="accountId"
          selectedKey={accountId || null}
          onSelectionChange={(key) => {
            if (key == null) return;
            setAccountId(String(key));
            if (String(key) === counterAccountId) setCounterAccountId('');
          }}
        >
          {choices.map((a) => (
            <SelectItem key={a.id} id={a.id} textValue={a.name}>
              {a.archivedAt ? `${a.name} (archived)` : a.name}
            </SelectItem>
          ))}
        </Select>
        {isTransfer ? (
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
            {choices
              .filter((a) => a.id !== accountId)
              .map((a) => (
                <SelectItem key={a.id} id={a.id} textValue={a.name}>
                  {a.archivedAt ? `${a.name} (archived)` : a.name}
                </SelectItem>
              ))}
          </Select>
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
        <AmountInput
          key={counterCurrency}
          label="Amount received each time"
          name="counterAmount"
          currency={counterCurrency}
          locale={fmt.locale}
          value={counterAmount}
          onChange={setCounterAmount}
          allowZero={false}
          errorMessage={errors.counterAmount}
          isRequired
          className="sm:max-w-[calc(50%-0.5rem)]"
        />
      )}

      <fieldset className="flex flex-col gap-4 border-t border-line pt-4">
        <legend className="sr-only">Schedule</legend>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_7rem_minmax(0,1fr)]">
          <Select
            label="Repeats"
            selectedKey={frequency}
            onSelectionChange={(key) => key && setFrequency(String(key) as RecurrenceFrequency)}
          >
            {RECURRENCE_FREQUENCIES.map((f) => (
              <SelectItem key={f} id={f}>
                {{ daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' }[f]}
              </SelectItem>
            ))}
          </Select>
          <TextField
            name="interval"
            label={`Every (${everyNumber === 1 ? unit.one : unit.many})`}
            inputMode="numeric"
            value={every}
            onChange={(v) => setEvery(v.replace(/\D/g, '').slice(0, 2))}
          />
          <DateField
            label="Starts"
            name="startDate"
            value={startDate}
            onChange={setStartDate}
            isRequired
          />
        </div>
        <p className="-mt-1 text-xs text-ink-muted" aria-live="polite">
          {startDate && everyNumber >= 1
            ? `${scheduleText({ frequency, interval: everyNumber, startDate }, fmt.dateLocale)}${startDate < fmt.today ? '. Dates before today are recorded right away.' : '.'}`
            : null}
        </p>
        <div className="grid items-end gap-4 sm:grid-cols-2">
          <Checkbox
            isSelected={hasEnd}
            onChange={(v) => {
              setHasEnd(v);
              clearError('endDate');
            }}
          >
            Ends on a date
          </Checkbox>
          {hasEnd && (
            <DateField
              label="Last date"
              name="endDate"
              value={endDate}
              onChange={setEndDate}
              minValue={startDate || undefined}
            />
          )}
        </div>
        <Switch isSelected={confirmFirst} onChange={setConfirmFirst}>
          Confirm first
        </Switch>
        <p className="-mt-3 text-xs text-ink-muted">
          {confirmFirst
            ? 'Each date waits for you to check the amount before it’s recorded. Handy for bills that vary.'
            : 'Each date is recorded automatically. Turn on to check the amount first.'}
        </p>
      </fieldset>

      <TextAreaField
        name="notes"
        label="Notes"
        placeholder="Optional"
        value={notes}
        onChange={setNotes}
        maxLength={1000}
      />
      {failure && (
        <InlineAlert tone="danger" title="Couldn’t save the recurring transaction">
          {failure}
        </InlineAlert>
      )}
      <DialogActions>
        <Button variant="secondary" onPress={onDone} isDisabled={pending}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" isPending={pending}>
          {rule ? 'Save changes' : 'Save schedule'}
        </Button>
      </DialogActions>
    </ValidatedForm>
  );
}
