import { useState, type FormEvent } from 'react';
import {
  ACCOUNT_KIND_LABELS,
  ACCOUNT_KINDS,
  CURRENCIES,
  CURRENCY_CODES,
  accountClassOf,
  createAccountSchema,
  type AccountDto,
  type AccountKind,
  type CurrencyCode,
} from '@monvora/shared';
import { AmountInput } from '@/components/money/amount-input';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/choice';
import { DateField } from '@/components/ui/date-field';
import { InlineAlert } from '@/components/ui/feedback';
import { TextField } from '@/components/ui/field';
import { DialogActions, FormDialog } from '@/components/ui/form-dialog';
import { Select, SelectItem } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { ValidatedForm } from '@/components/ui/validated-form';
import { ApiError, fieldErrorsFrom } from '@/lib/api';
import { useFormErrors } from '@/lib/use-form-errors';
import { useFormat } from '../me/api';
import { useCreateAccount, useUpdateAccount } from './api';

/** Create or edit an account. Money owed is entered as a positive "amount owed". */
export function AccountFormDialog({
  isOpen,
  onOpenChange,
  account,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  account?: AccountDto;
}) {
  const create = useCreateAccount();
  const update = useUpdateAccount();
  const pending = create.isPending || update.isPending;
  return (
    <FormDialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={account ? 'Edit account' : 'New account'}
      description={account ? undefined : 'A place money lives, or a card or loan you owe on.'}
      isPending={pending}
    >
      <AccountForm
        key={account?.id ?? 'new'}
        account={account}
        onDone={() => onOpenChange(false)}
        create={create}
        update={update}
      />
    </FormDialog>
  );
}

function AccountForm({
  account,
  onDone,
  create,
  update,
}: {
  account?: AccountDto;
  onDone: () => void;
  create: ReturnType<typeof useCreateAccount>;
  update: ReturnType<typeof useUpdateAccount>;
}) {
  const fmt = useFormat();
  const toast = useToast();
  const { formRef, errors, setErrors, onFieldInput } = useFormErrors();
  const [failure, setFailure] = useState<string | null>(null);

  const [name, setName] = useState(account?.name ?? '');
  const [kind, setKind] = useState<AccountKind>(account?.kind ?? 'bank');
  const [currency, setCurrency] = useState<CurrencyCode>(account?.currency ?? fmt.currency);
  const [institution, setInstitution] = useState(account?.institution ?? '');
  const [amount, setAmount] = useState(() =>
    account
      ? account.class === 'liability'
        ? account.openingBalance.replace(/^-/, '')
        : account.openingBalance
      : '',
  );
  const [openingDate, setOpeningDate] = useState(account?.openingDate ?? fmt.today);
  const [includeInNetWorth, setIncludeInNetWorth] = useState(account?.includeInNetWorth ?? true);
  const isLiability = accountClassOf(kind) === 'liability';
  const pending = create.isPending || update.isPending;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setFailure(null);
    const magnitude = amount || '0';
    const openingBalance =
      isLiability && magnitude !== '0' && !magnitude.startsWith('-') ? `-${magnitude}` : magnitude;
    const input = {
      name,
      kind,
      ...(account ? {} : { currency }),
      openingBalance,
      openingDate,
      institution: institution.trim() || null,
      includeInNetWorth,
    };
    const parsed = createAccountSchema.safeParse(input);
    if (!parsed.success) {
      const found: Record<string, string> = {};
      for (const i of parsed.error.issues) {
        const key = String(i.path[0]) === 'openingBalance' ? 'amount' : String(i.path[0]);
        found[key] ??= i.message;
      }
      setErrors(found);
      return;
    }
    try {
      if (account) {
        await update.mutateAsync({ id: account.id, version: account.version, ...parsed.data });
        toast({ message: 'Changes saved.' });
      } else {
        await create.mutateAsync(parsed.data);
        toast({ message: `${parsed.data.name} added.` });
      }
      onDone();
    } catch (error) {
      const found = fieldErrorsFrom(error, { openingBalance: 'amount' });
      setErrors(found);
      if (Object.keys(found).length === 0) {
        setFailure(error instanceof ApiError ? error.message : 'Something went wrong.');
      }
    }
  }

  return (
    <ValidatedForm
      formRef={formRef}
      errors={errors}
      onFieldInput={onFieldInput}
      onSubmit={onSubmit}
    >
      <TextField
        name="name"
        label="Name"
        placeholder="e.g. BCA Payroll"
        value={name}
        onChange={setName}
        isRequired
        autoFocus
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label="Type"
          selectedKey={kind}
          onSelectionChange={(key) => key && setKind(String(key) as AccountKind)}
        >
          {ACCOUNT_KINDS.map((k) => (
            <SelectItem key={k} id={k}>
              {ACCOUNT_KIND_LABELS[k]}
            </SelectItem>
          ))}
        </Select>
        <TextField
          name="institution"
          label="Bank or provider"
          placeholder="Optional"
          value={institution}
          onChange={setInstitution}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <AmountInput
          label={isLiability ? 'Amount owed' : 'Opening balance'}
          name="amount"
          currency={currency}
          locale={fmt.locale}
          value={amount}
          onChange={setAmount}
          allowNegative={!isLiability}
          description={isLiability ? 'Recorded as money owed.' : 'Empty means zero.'}
          errorMessage={errors.amount}
        />
        <DateField
          label="As of"
          name="openingDate"
          value={openingDate}
          onChange={setOpeningDate}
          isRequired
        />
      </div>
      <Checkbox isSelected={includeInNetWorth} onChange={setIncludeInNetWorth}>
        Count toward totals and net worth
      </Checkbox>
      {account ? (
        <p className="-mt-2 text-xs text-ink-muted">
          Currency: {account.currency}. An account’s currency can’t change once it exists.
        </p>
      ) : (
        <Select
          label="Currency"
          description={
            currency === fmt.currency
              ? 'Your base currency.'
              : `Totals convert it to ${fmt.currency} at the ECB reference rate. It can’t change later.`
          }
          selectedKey={currency}
          onSelectionChange={(key) => key && setCurrency(String(key) as CurrencyCode)}
        >
          {[fmt.currency, ...CURRENCY_CODES.filter((c) => c !== fmt.currency)].map((code) => (
            <SelectItem key={code} id={code} textValue={`${code} ${CURRENCIES[code].name}`}>
              {`${code} · ${CURRENCIES[code].name}`}
            </SelectItem>
          ))}
        </Select>
      )}
      {failure && (
        <InlineAlert tone="danger" title="Couldn’t save the account">
          {failure}
        </InlineAlert>
      )}
      <DialogActions>
        <Button variant="secondary" onPress={onDone} isDisabled={pending}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" isPending={pending}>
          {account ? 'Save changes' : 'Add account'}
        </Button>
      </DialogActions>
    </ValidatedForm>
  );
}
