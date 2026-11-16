import { useState, type FormEvent } from 'react';
import {
  debtPaymentSchema,
  debtTermsSchema,
  type AccountDto,
  type DebtDetail,
} from '@monvora/shared';
import { AmountInput } from '@/components/money/amount-input';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/date-field';
import { InlineAlert } from '@/components/ui/feedback';
import { TextAreaField, TextField } from '@/components/ui/field';
import { DialogActions, FormDialog } from '@/components/ui/form-dialog';
import { Select, SelectItem } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { ValidatedForm } from '@/components/ui/validated-form';
import { ApiError, fieldErrorsFrom } from '@/lib/api';
import { useFormErrors } from '@/lib/use-form-errors';
import { useAccounts } from '../accounts/api';
import { useFormat } from '../me/api';
import { useRecordPayment, useSaveTerms } from './api';

function issuesToErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const found: Record<string, string> = {};
  for (const issue of issues) found[String(issue.path[0])] ??= issue.message;
  return found;
}

/** The details on a statement: rate, minimum, due day, original amount. */
export function TermsFormDialog({
  debt,
  isOpen,
  onOpenChange,
}: {
  debt: DebtDetail;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const save = useSaveTerms();
  return (
    <FormDialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={debt.terms ? 'Edit debt details' : 'Add debt details'}
      description="Copy what your statement or loan agreement says. Every field is optional."
      isPending={save.isPending}
    >
      <TermsForm key={String(isOpen)} debt={debt} save={save} onDone={() => onOpenChange(false)} />
    </FormDialog>
  );
}

function TermsForm({
  debt,
  save,
  onDone,
}: {
  debt: DebtDetail;
  save: ReturnType<typeof useSaveTerms>;
  onDone: () => void;
}) {
  const fmt = useFormat();
  const toast = useToast();
  const { formRef, errors, setErrors, onFieldInput } = useFormErrors();
  const [failure, setFailure] = useState<string | null>(null);
  const t = debt.terms;
  const [lender, setLender] = useState(t?.lender ?? '');
  const [rate, setRate] = useState(t?.interestRate ? String(Number(t.interestRate)) : '');
  const [minimum, setMinimum] = useState(t?.minimumPayment ?? '');
  const [dueDay, setDueDay] = useState(t?.dueDay ? String(t.dueDay) : '');
  const [original, setOriginal] = useState(t?.originalAmount ?? '');
  const [startDate, setStartDate] = useState(t?.startDate ?? '');
  const [notes, setNotes] = useState(t?.notes ?? '');

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setFailure(null);
    const parsed = debtTermsSchema.safeParse({
      lender: lender.trim() || null,
      // "2,95" and "2.95" both mean 2.95 percent.
      interestRate: rate.trim() ? rate.trim().replace(',', '.') : null,
      minimumPayment: minimum || null,
      dueDay: dueDay ? Number(dueDay) : null,
      originalAmount: original || null,
      startDate: startDate || null,
      notes: notes.trim() || null,
      ...(t ? { version: t.version } : {}),
    });
    if (!parsed.success) return setErrors(issuesToErrors(parsed.error.issues));
    try {
      await save.mutateAsync({ id: debt.accountId, input: parsed.data });
      toast({ message: 'Debt details saved.' });
      onDone();
    } catch (error) {
      const found = fieldErrorsFrom(error);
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
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          name="lender"
          label="Lender"
          placeholder="e.g. Bank Mandiri"
          value={lender}
          onChange={setLender}
          maxLength={80}
          autoFocus
        />
        <TextField
          name="interestRate"
          label="Interest rate (% a year)"
          placeholder="e.g. 21"
          inputMode="decimal"
          value={rate}
          onChange={(v) => setRate(v.replace(/[^\d.,]/g, ''))}
          description="Monthly 1,75% is 21% a year."
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <AmountInput
          label="Minimum payment"
          name="minimumPayment"
          currency={debt.currency}
          locale={fmt.locale}
          value={minimum}
          onChange={setMinimum}
          allowZero={false}
          errorMessage={errors.minimumPayment}
        />
        <TextField
          name="dueDay"
          label="Due day of the month"
          placeholder="1–31"
          inputMode="numeric"
          value={dueDay}
          onChange={(v) => setDueDay(v.replace(/\D/g, '').slice(0, 2))}
          description="Short months use their last day."
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <AmountInput
          label="Original amount"
          name="originalAmount"
          currency={debt.currency}
          locale={fmt.locale}
          value={original}
          onChange={setOriginal}
          allowZero={false}
          errorMessage={errors.originalAmount}
          description="What you borrowed, for the progress bar."
        />
        <DateField label="Since" name="startDate" value={startDate} onChange={setStartDate} />
      </div>
      <TextAreaField
        name="notes"
        label="Notes"
        placeholder="Optional"
        value={notes}
        onChange={setNotes}
        maxLength={1000}
      />
      {failure && (
        <InlineAlert tone="danger" title="Couldn’t save the details">
          {failure}
        </InlineAlert>
      )}
      <DialogActions>
        <Button variant="secondary" onPress={onDone} isDisabled={save.isPending}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" isPending={save.isPending}>
          Save details
        </Button>
      </DialogActions>
    </ValidatedForm>
  );
}

/** Pay from one of your accounts; interest and fee parts become expenses. */
export function PaymentFormDialog({
  debt,
  isOpen,
  onOpenChange,
}: {
  debt: DebtDetail;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const record = useRecordPayment();
  return (
    <FormDialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={`Record a payment to ${debt.name}`}
      description="The whole amount moves from your account to the debt. Any interest and fees in it count as spending."
      isPending={record.isPending}
    >
      <PaymentForm
        key={String(isOpen)}
        debt={debt}
        record={record}
        onDone={() => onOpenChange(false)}
      />
    </FormDialog>
  );
}

function PaymentForm({
  debt,
  record,
  onDone,
}: {
  debt: DebtDetail;
  record: ReturnType<typeof useRecordPayment>;
  onDone: () => void;
}) {
  const fmt = useFormat();
  const toast = useToast();
  const accounts = useAccounts();
  const { formRef, errors, setErrors, onFieldInput, clearError } = useFormErrors();
  const [failure, setFailure] = useState<string | null>(null);
  const choices: AccountDto[] = (accounts.data?.accounts ?? []).filter(
    (a) => a.class === 'asset' && a.currency === debt.currency && !a.archivedAt,
  );
  const [fromAccountId, setFromAccountId] = useState('');
  const from = fromAccountId || choices[0]?.id || '';
  const [total, setTotal] = useState(debt.terms?.minimumPayment ?? '');
  const [interest, setInterest] = useState('');
  const [fees, setFees] = useState('');
  const [paidOn, setPaidOn] = useState(fmt.today);
  const [note, setNote] = useState('');

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setFailure(null);
    if (!total) return setErrors({ total: 'Enter the amount you paid.' });
    if (!from) return setErrors({ fromAccountId: 'Choose the account you paid from.' });
    const parsed = debtPaymentSchema.safeParse({
      fromAccountId: from,
      total,
      ...(interest ? { interest } : {}),
      ...(fees ? { fees } : {}),
      paidOn,
      ...(note.trim() ? { note: note.trim() } : {}),
    });
    if (!parsed.success) return setErrors(issuesToErrors(parsed.error.issues));
    try {
      await record.mutateAsync({ id: debt.accountId, input: parsed.data });
      toast({ message: 'Payment recorded.' });
      onDone();
    } catch (error) {
      const found = fieldErrorsFrom(error);
      setErrors(found);
      if (Object.keys(found).length === 0) {
        setFailure(error instanceof ApiError ? error.message : 'Something went wrong.');
      }
    }
  }

  if (accounts.isSuccess && choices.length === 0) {
    return (
      <InlineAlert tone="warning" title={`No ${debt.currency} account to pay from`}>
        Add a bank, cash or e-wallet account in {debt.currency}, or record a transfer into this debt
        with the amount received.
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
      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label="Paid from"
          name="fromAccountId"
          selectedKey={from || null}
          onSelectionChange={(key) => {
            if (key == null) return;
            setFromAccountId(String(key));
            clearError('fromAccountId');
          }}
        >
          {choices.map((a) => (
            <SelectItem key={a.id} id={a.id} textValue={a.name}>
              {a.name}
            </SelectItem>
          ))}
        </Select>
        <DateField label="Date" name="paidOn" value={paidOn} onChange={setPaidOn} isRequired />
      </div>
      <AmountInput
        label="Total paid"
        name="total"
        currency={debt.currency}
        locale={fmt.locale}
        value={total}
        onChange={setTotal}
        allowZero={false}
        errorMessage={errors.total}
        isRequired
        autoFocus
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <AmountInput
          label="Of which interest"
          name="interest"
          currency={debt.currency}
          locale={fmt.locale}
          value={interest}
          onChange={setInterest}
          allowZero={false}
          errorMessage={errors.interest}
          description="Optional, from the statement."
        />
        <AmountInput
          label="Of which fees"
          name="fees"
          currency={debt.currency}
          locale={fmt.locale}
          value={fees}
          onChange={setFees}
          allowZero={false}
          errorMessage={errors.fees}
          description="Late fees, admin fees."
        />
      </div>
      <p className="-mt-1 text-xs text-ink-muted">The rest reduces what you owe.</p>
      <TextField
        name="note"
        label="Description"
        placeholder={`Payment to ${debt.name}`}
        value={note}
        onChange={setNote}
        maxLength={140}
      />
      {failure && (
        <InlineAlert tone="danger" title="Couldn’t record the payment">
          {failure}
        </InlineAlert>
      )}
      <DialogActions>
        <Button variant="secondary" onPress={onDone} isDisabled={record.isPending}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" isPending={record.isPending}>
          Record payment
        </Button>
      </DialogActions>
    </ValidatedForm>
  );
}
