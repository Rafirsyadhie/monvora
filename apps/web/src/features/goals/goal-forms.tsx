import { useState, type FormEvent } from 'react';
import {
  contributionSchema,
  createGoalSchema,
  updateGoalSchema,
  type GoalDetail,
} from '@monvora/shared';
import { AmountInput } from '@/components/money/amount-input';
import { MoneyText } from '@/components/money/money-text';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/choice';
import { DateField } from '@/components/ui/date-field';
import { InlineAlert } from '@/components/ui/feedback';
import { TextAreaField, TextField } from '@/components/ui/field';
import { DialogActions, FormDialog } from '@/components/ui/form-dialog';
import { useToast } from '@/components/ui/toast';
import { ValidatedForm } from '@/components/ui/validated-form';
import { ApiError, fieldErrorsFrom } from '@/lib/api';
import { useFormErrors } from '@/lib/use-form-errors';
import { useFormat } from '../me/api';
import { useContribute, useCreateGoal, useUpdateGoal } from './api';

function issuesToErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const found: Record<string, string> = {};
  for (const issue of issues) found[String(issue.path[0])] ??= issue.message;
  return found;
}

export function GoalFormDialog({
  isOpen,
  onOpenChange,
  goal,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  goal?: GoalDetail;
}) {
  const create = useCreateGoal();
  const update = useUpdateGoal();
  return (
    <FormDialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={goal ? 'Edit goal' : 'New savings goal'}
      description={
        goal
          ? undefined
          : 'Set aside part of what you already have. Nothing moves between your accounts.'
      }
      isPending={create.isPending || update.isPending}
    >
      <GoalForm
        key={`${goal?.id ?? 'new'}-${isOpen}`}
        goal={goal}
        create={create}
        update={update}
        onDone={() => onOpenChange(false)}
      />
    </FormDialog>
  );
}

function GoalForm({
  goal,
  create,
  update,
  onDone,
}: {
  goal?: GoalDetail;
  create: ReturnType<typeof useCreateGoal>;
  update: ReturnType<typeof useUpdateGoal>;
  onDone: () => void;
}) {
  const fmt = useFormat();
  const toast = useToast();
  const { formRef, errors, setErrors, onFieldInput } = useFormErrors();
  const [failure, setFailure] = useState<string | null>(null);
  const [name, setName] = useState(goal?.name ?? '');
  const [target, setTarget] = useState(goal?.targetAmount ?? '');
  const [targetDate, setTargetDate] = useState(goal?.targetDate ?? '');
  const [initial, setInitial] = useState('');
  const [notes, setNotes] = useState(goal?.notes ?? '');
  const pending = create.isPending || update.isPending;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setFailure(null);
    if (!target) return setErrors({ targetAmount: 'Enter how much you want to save.' });
    const common = {
      name,
      targetAmount: target,
      targetDate: targetDate || null,
      notes: notes.trim() || null,
    };
    try {
      if (goal) {
        const parsed = updateGoalSchema.safeParse({ ...common, version: goal.version });
        if (!parsed.success) return setErrors(issuesToErrors(parsed.error.issues));
        await update.mutateAsync({ id: goal.id, input: parsed.data });
        toast({ message: 'Changes saved.' });
      } else {
        const parsed = createGoalSchema.safeParse({
          ...common,
          ...(initial ? { initialAmount: initial } : {}),
        });
        if (!parsed.success) return setErrors(issuesToErrors(parsed.error.issues));
        const created = await create.mutateAsync(parsed.data);
        toast({ message: `${created.name} created.` });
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
        placeholder="e.g. Emergency fund"
        value={name}
        onChange={setName}
        maxLength={60}
        isRequired
        autoFocus
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <AmountInput
          label="Target"
          name="targetAmount"
          currency={fmt.currency}
          locale={fmt.locale}
          value={target}
          onChange={setTarget}
          allowZero={false}
          errorMessage={errors.targetAmount}
          isRequired
        />
        <DateField
          label="Target date"
          name="targetDate"
          value={targetDate}
          onChange={setTargetDate}
          minValue={fmt.today}
          description="Optional. Shows how much to set aside each month."
        />
      </div>
      {!goal && (
        <AmountInput
          label="Already set aside"
          name="initialAmount"
          currency={fmt.currency}
          locale={fmt.locale}
          value={initial}
          onChange={setInitial}
          allowZero={false}
          errorMessage={errors.initialAmount}
          description="Optional: money you’ve already saved toward this."
        />
      )}
      <TextAreaField
        name="notes"
        label="Notes"
        placeholder="Optional"
        value={notes}
        onChange={setNotes}
        maxLength={1000}
      />
      {failure && (
        <InlineAlert tone="danger" title="Couldn’t save the goal">
          {failure}
        </InlineAlert>
      )}
      <DialogActions>
        <Button variant="secondary" onPress={onDone} isDisabled={pending}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" isPending={pending}>
          {goal ? 'Save changes' : 'Create goal'}
        </Button>
      </DialogActions>
    </ValidatedForm>
  );
}

const KIND_OPTIONS = [
  { id: 'add', label: 'Set aside' },
  { id: 'withdraw', label: 'Take out' },
] as const;

/** Set aside more for a goal, or take some back. Balances stay as they are. */
export function ContributionDialog({
  goal,
  isOpen,
  onOpenChange,
  initialKind = 'add',
}: {
  goal: GoalDetail;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  initialKind?: 'add' | 'withdraw';
}) {
  const save = useContribute();
  return (
    <FormDialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={goal.name}
      description="This only changes what’s earmarked for the goal. Your accounts aren’t touched."
      isPending={save.isPending}
    >
      <ContributionForm
        key={`${initialKind}-${isOpen}`}
        goal={goal}
        save={save}
        initialKind={initialKind}
        onDone={() => onOpenChange(false)}
      />
    </FormDialog>
  );
}

function ContributionForm({
  goal,
  save,
  initialKind,
  onDone,
}: {
  goal: GoalDetail;
  save: ReturnType<typeof useContribute>;
  initialKind: 'add' | 'withdraw';
  onDone: () => void;
}) {
  const fmt = useFormat();
  const toast = useToast();
  const { formRef, errors, setErrors, onFieldInput } = useFormErrors();
  const [failure, setFailure] = useState<string | null>(null);
  const [kind, setKind] = useState<'add' | 'withdraw'>(initialKind);
  const [amount, setAmount] = useState(
    kind === 'add' && goal.monthlyNeeded ? goal.monthlyNeeded : '',
  );
  const [date, setDate] = useState(fmt.today);
  const [note, setNote] = useState('');

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setFailure(null);
    if (!amount) return setErrors({ amount: 'Enter an amount greater than zero.' });
    const parsed = contributionSchema.safeParse({
      kind,
      amount,
      contributedOn: date,
      ...(note.trim() ? { note: note.trim() } : {}),
    });
    if (!parsed.success) return setErrors(issuesToErrors(parsed.error.issues));
    try {
      const updated = await save.mutateAsync({ id: goal.id, input: parsed.data });
      toast({
        message:
          updated.status === 'achieved' && goal.status !== 'achieved'
            ? `${goal.name} reached. Well done.`
            : kind === 'add'
              ? 'Set aside.'
              : 'Taken out of the goal.',
      });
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
      <SegmentedControl
        label="Action"
        options={KIND_OPTIONS}
        value={kind}
        onChange={(k) => setKind(k as 'add' | 'withdraw')}
        className="self-start"
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <AmountInput
          key={kind}
          label="Amount"
          name="amount"
          currency={goal.currency}
          locale={fmt.locale}
          value={amount}
          onChange={setAmount}
          allowZero={false}
          errorMessage={errors.amount}
          isRequired
          autoFocus
        />
        <DateField label="Date" name="contributedOn" value={date} onChange={setDate} isRequired />
      </div>
      <p className="-mt-1 text-xs text-ink-muted">
        {kind === 'withdraw' ? (
          <>
            Set aside now:{' '}
            <MoneyText
              amount={goal.allocated}
              currency={goal.currency}
              locale={fmt.locale}
              tone="muted"
            />
            .
          </>
        ) : goal.monthlyNeeded ? (
          <>
            <MoneyText
              amount={goal.monthlyNeeded}
              currency={goal.currency}
              locale={fmt.locale}
              tone="muted"
            />{' '}
            a month reaches the target on time.
          </>
        ) : null}
      </p>
      <TextField
        name="note"
        label="Note"
        placeholder="Optional"
        value={note}
        onChange={setNote}
        maxLength={140}
      />
      {failure && (
        <InlineAlert tone="danger" title="Couldn’t save">
          {failure}
        </InlineAlert>
      )}
      <DialogActions>
        <Button variant="secondary" onPress={onDone} isDisabled={save.isPending}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" isPending={save.isPending}>
          {kind === 'add' ? 'Set aside' : 'Take out'}
        </Button>
      </DialogActions>
    </ValidatedForm>
  );
}
