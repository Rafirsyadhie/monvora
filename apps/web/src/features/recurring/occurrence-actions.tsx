import { useState, type FormEvent } from 'react';
import type { OccurrenceDto, OccurrenceStatus, TransactionType } from '@monvora/shared';
import { AmountInput } from '@/components/money/amount-input';
import { MoneyText } from '@/components/money/money-text';
import { Button } from '@/components/ui/button';
import { InlineAlert, Tag } from '@/components/ui/feedback';
import { DialogActions, FormDialog } from '@/components/ui/form-dialog';
import { useToast } from '@/components/ui/toast';
import { ValidatedForm } from '@/components/ui/validated-form';
import { ApiError } from '@/lib/api';
import { formatDate } from '@/lib/dates';
import { useFormErrors } from '@/lib/use-form-errors';
import { useFormat } from '../me/api';
import { useConfirmOccurrence, useSkipOccurrence } from './api';

const STATUS_VIEW: Record<
  OccurrenceStatus,
  { label: string; tone: 'neutral' | 'brand' | 'warning' | 'negative' }
> = {
  posted: { label: 'Recorded', tone: 'neutral' },
  pending: { label: 'Waiting for you', tone: 'brand' },
  skipped: { label: 'Skipped', tone: 'neutral' },
  failed: { label: 'Couldn’t record', tone: 'negative' },
};

export function OccurrenceStatusTag({ status }: { status: OccurrenceStatus }) {
  const view = STATUS_VIEW[status];
  return <Tag tone={view.tone}>{view.label}</Tag>;
}

/** An amount signed by type: income +green, expense −ink, transfer muted. */
export function SignedAmount({
  amount,
  currency,
  type,
  className,
}: {
  amount: string;
  currency: OccurrenceDto['currency'];
  type: TransactionType;
  className?: string;
}) {
  const fmt = useFormat();
  if (type === 'income') {
    return (
      <MoneyText
        amount={amount}
        currency={currency}
        locale={fmt.locale}
        sign="always"
        tone="positive"
        className={className}
      />
    );
  }
  if (type === 'expense') {
    return (
      <MoneyText
        amount={`-${amount}`}
        currency={currency}
        locale={fmt.locale}
        className={className}
      />
    );
  }
  return (
    <MoneyText
      amount={amount}
      currency={currency}
      locale={fmt.locale}
      tone="muted"
      className={className}
    />
  );
}

/** Confirm (with the real amount) or skip a held date; retry or skip a failed one. */
export function OccurrenceActions({ occurrence }: { occurrence: OccurrenceDto }) {
  const toast = useToast();
  const skip = useSkipOccurrence();
  const [confirming, setConfirming] = useState(false);
  const failed = occurrence.status === 'failed';
  return (
    <div className="flex shrink-0 gap-2">
      <Button
        size="sm"
        variant={failed ? 'secondary' : 'primary'}
        onPress={() => setConfirming(true)}
      >
        {failed ? 'Try again' : 'Confirm'}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        isPending={skip.isPending}
        onPress={async () => {
          try {
            await skip.mutateAsync(occurrence.id);
            toast({ message: `${occurrence.label} on this date skipped.` });
          } catch (error) {
            toast({ tone: 'danger', message: (error as Error).message });
          }
        }}
      >
        Skip
      </Button>
      <ConfirmDialog occurrence={occurrence} isOpen={confirming} onOpenChange={setConfirming} />
    </div>
  );
}

function ConfirmDialog({
  occurrence,
  isOpen,
  onOpenChange,
}: {
  occurrence: OccurrenceDto;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const fmt = useFormat();
  const toast = useToast();
  const confirm = useConfirmOccurrence();
  const { formRef, errors, setErrors, onFieldInput } = useFormErrors();
  const [amount, setAmount] = useState(occurrence.amount);
  const [failure, setFailure] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setFailure(null);
    if (!amount) {
      setErrors({ amount: 'Enter an amount greater than zero.' });
      return;
    }
    try {
      await confirm.mutateAsync({ id: occurrence.id, input: { amount } });
      toast({ message: `${occurrence.label} recorded.` });
      onOpenChange(false);
    } catch (error) {
      setFailure(error instanceof ApiError ? error.message : 'Something went wrong.');
    }
  }

  return (
    <FormDialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={`Record ${occurrence.label}`}
      description={`Scheduled for ${formatDate(occurrence.date, fmt.dateLocale, 'long')}.`}
      isPending={confirm.isPending}
    >
      <ValidatedForm
        formRef={formRef}
        errors={errors}
        onFieldInput={onFieldInput}
        onSubmit={onSubmit}
      >
        {occurrence.status === 'failed' && occurrence.reason && (
          <InlineAlert tone="warning" title="Last time this couldn’t be recorded">
            {occurrence.reason}
          </InlineAlert>
        )}
        <AmountInput
          label="Amount"
          name="amount"
          currency={occurrence.currency}
          locale={fmt.locale}
          value={amount}
          onChange={setAmount}
          allowZero={false}
          errorMessage={errors.amount}
          description="Change it if this bill came out different."
          isRequired
          autoFocus
        />
        {failure && (
          <InlineAlert tone="danger" title="Couldn’t record it">
            {failure}
          </InlineAlert>
        )}
        <DialogActions>
          <Button
            variant="secondary"
            onPress={() => onOpenChange(false)}
            isDisabled={confirm.isPending}
          >
            Cancel
          </Button>
          <Button type="submit" variant="primary" isPending={confirm.isPending}>
            Record transaction
          </Button>
        </DialogActions>
      </ValidatedForm>
    </FormDialog>
  );
}
