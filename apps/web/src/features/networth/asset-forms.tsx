import { useState, type FormEvent } from 'react';
import {
  ASSET_CATEGORIES,
  ASSET_CATEGORY_LABELS,
  CURRENCIES,
  CURRENCY_CODES,
  createAssetSchema,
  updateAssetSchema,
  valuationSchema,
  type AssetCategory,
  type AssetDetail,
  type CurrencyCode,
} from '@monvora/shared';
import { AmountInput } from '@/components/money/amount-input';
import { MoneyText } from '@/components/money/money-text';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/choice';
import { DateField } from '@/components/ui/date-field';
import { InlineAlert } from '@/components/ui/feedback';
import { TextAreaField, TextField } from '@/components/ui/field';
import { DialogActions, FormDialog } from '@/components/ui/form-dialog';
import { Select, SelectItem } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { ValidatedForm } from '@/components/ui/validated-form';
import { ApiError, fieldErrorsFrom } from '@/lib/api';
import { formatDate } from '@/lib/dates';
import { useFormErrors } from '@/lib/use-form-errors';
import { useFormat } from '../me/api';
import { useAddValuation, useCreateAsset, useUpdateAsset } from './api';

const CATEGORY_HINTS: Record<AssetCategory, string> = {
  real_estate: 'A house, apartment or land.',
  vehicle: 'A car, motorbike or boat.',
  valuables: 'Gold, jewellery, art or collectibles.',
  other: 'Anything else of value you own.',
};

function issuesToErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const found: Record<string, string> = {};
  for (const issue of issues) found[String(issue.path[0])] ??= issue.message;
  return found;
}

/** Add something you own, or edit one. Its value is an estimate, never a balance. */
export function AssetFormDialog({
  isOpen,
  onOpenChange,
  asset,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  asset?: AssetDetail;
}) {
  const create = useCreateAsset();
  const update = useUpdateAsset();
  return (
    <FormDialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={asset ? 'Edit asset' : 'Add an asset'}
      description={
        asset
          ? undefined
          : 'Something you own that isn’t an account, like a house or a car. Its value is your own estimate.'
      }
      isPending={create.isPending || update.isPending}
    >
      <AssetForm
        key={`${asset?.id ?? 'new'}-${isOpen}`}
        asset={asset}
        create={create}
        update={update}
        onDone={() => onOpenChange(false)}
      />
    </FormDialog>
  );
}

function AssetForm({
  asset,
  create,
  update,
  onDone,
}: {
  asset?: AssetDetail;
  create: ReturnType<typeof useCreateAsset>;
  update: ReturnType<typeof useUpdateAsset>;
  onDone: () => void;
}) {
  const fmt = useFormat();
  const toast = useToast();
  const { formRef, errors, setErrors, onFieldInput } = useFormErrors();
  const [failure, setFailure] = useState<string | null>(null);
  const [name, setName] = useState(asset?.name ?? '');
  const [category, setCategory] = useState<AssetCategory>(asset?.category ?? 'real_estate');
  const [currency, setCurrency] = useState<CurrencyCode>(fmt.currency);
  const [value, setValue] = useState('');
  const [valuedOn, setValuedOn] = useState(fmt.today);
  const [counted, setCounted] = useState(asset?.includeInNetWorth ?? true);
  const [notes, setNotes] = useState(asset?.notes ?? '');
  const pending = create.isPending || update.isPending;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setFailure(null);
    const common = { name, category, includeInNetWorth: counted, notes: notes.trim() || null };
    try {
      if (asset) {
        const parsed = updateAssetSchema.safeParse({ ...common, version: asset.version });
        if (!parsed.success) return setErrors(issuesToErrors(parsed.error.issues));
        await update.mutateAsync({ id: asset.id, input: parsed.data });
        toast({ message: 'Changes saved.' });
      } else {
        if (!value) return setErrors({ value: 'Enter what it’s worth today, roughly.' });
        const parsed = createAssetSchema.safeParse({ ...common, currency, value, valuedOn });
        if (!parsed.success) return setErrors(issuesToErrors(parsed.error.issues));
        const created = await create.mutateAsync(parsed.data);
        toast({ message: `${created.name} added to your net worth.` });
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
        placeholder="e.g. House in Depok"
        value={name}
        onChange={setName}
        maxLength={60}
        isRequired
        autoFocus
      />
      <Select
        label="Type"
        description={CATEGORY_HINTS[category]}
        selectedKey={category}
        onSelectionChange={(key) => key && setCategory(String(key) as AssetCategory)}
      >
        {ASSET_CATEGORIES.map((c) => (
          <SelectItem key={c} id={c}>
            {ASSET_CATEGORY_LABELS[c]}
          </SelectItem>
        ))}
      </Select>
      {!asset && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <AmountInput
              label="Estimated value"
              name="value"
              currency={currency}
              locale={fmt.locale}
              value={value}
              onChange={setValue}
              errorMessage={errors.value}
              description="What it would sell for today."
              isRequired
            />
            <DateField
              label="Valued on"
              name="valuedOn"
              value={valuedOn}
              onChange={setValuedOn}
              maxValue={fmt.today}
              isRequired
            />
          </div>
          <Select
            label="Currency"
            description={
              currency === fmt.currency
                ? 'Your base currency.'
                : `Net worth converts it to ${fmt.currency} at the ECB reference rate. It can’t change later.`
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
        </>
      )}
      <Checkbox isSelected={counted} onChange={setCounted}>
        Count toward net worth
      </Checkbox>
      <TextAreaField
        name="notes"
        label="Notes"
        placeholder="Optional"
        value={notes}
        onChange={setNotes}
        maxLength={1000}
      />
      {!asset && (
        <p className="-mt-1 text-xs text-ink-muted">
          Bank, e-wallet and investment accounts already count toward net worth. Don’t add them
          here.
        </p>
      )}
      {failure && (
        <InlineAlert tone="danger" title="Couldn’t save the asset">
          {failure}
        </InlineAlert>
      )}
      <DialogActions>
        <Button variant="secondary" onPress={onDone} isDisabled={pending}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" isPending={pending}>
          {asset ? 'Save changes' : 'Add asset'}
        </Button>
      </DialogActions>
    </ValidatedForm>
  );
}

/** A new estimate of what the asset is worth. The same date replaces the earlier one. */
export function ValuationDialog({
  asset,
  isOpen,
  onOpenChange,
}: {
  asset: AssetDetail;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const save = useAddValuation();
  return (
    <FormDialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={`Update ${asset.name}`}
      description="Enter what it’s worth now. Earlier values stay in its history."
      isPending={save.isPending}
    >
      <ValuationForm
        key={String(isOpen)}
        asset={asset}
        save={save}
        onDone={() => onOpenChange(false)}
      />
    </FormDialog>
  );
}

function ValuationForm({
  asset,
  save,
  onDone,
}: {
  asset: AssetDetail;
  save: ReturnType<typeof useAddValuation>;
  onDone: () => void;
}) {
  const fmt = useFormat();
  const toast = useToast();
  const { formRef, errors, setErrors, onFieldInput } = useFormErrors();
  const [failure, setFailure] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const [valuedOn, setValuedOn] = useState(fmt.today);
  const [note, setNote] = useState('');
  const replaces = asset.valuations.find((v) => v.valuedOn === valuedOn);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setFailure(null);
    if (!value) return setErrors({ value: 'Enter what it’s worth.' });
    const parsed = valuationSchema.safeParse({
      value,
      valuedOn,
      ...(note.trim() ? { note: note.trim() } : {}),
    });
    if (!parsed.success) return setErrors(issuesToErrors(parsed.error.issues));
    try {
      await save.mutateAsync({ id: asset.id, input: parsed.data });
      toast({ message: 'Value updated.' });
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
        <AmountInput
          label="Estimated value"
          name="value"
          currency={asset.currency}
          locale={fmt.locale}
          value={value}
          onChange={setValue}
          errorMessage={errors.value}
          isRequired
          autoFocus
        />
        <DateField
          label="Valued on"
          name="valuedOn"
          value={valuedOn}
          onChange={setValuedOn}
          maxValue={fmt.today}
          isRequired
        />
      </div>
      <p className="-mt-1 text-xs text-ink-muted">
        {replaces ? (
          <>
            Replaces the value of{' '}
            <MoneyText
              amount={replaces.value}
              currency={asset.currency}
              locale={fmt.locale}
              tone="muted"
            />{' '}
            on {formatDate(replaces.valuedOn, fmt.dateLocale)}.
          </>
        ) : (
          <>
            Last value:{' '}
            <MoneyText
              amount={asset.value}
              currency={asset.currency}
              locale={fmt.locale}
              tone="muted"
            />{' '}
            on {formatDate(asset.valuedOn, fmt.dateLocale)}.
          </>
        )}
      </p>
      <TextField
        name="note"
        label="Note"
        placeholder="Optional, e.g. agent’s appraisal"
        value={note}
        onChange={setNote}
        maxLength={140}
      />
      {failure && (
        <InlineAlert tone="danger" title="Couldn’t update the value">
          {failure}
        </InlineAlert>
      )}
      <DialogActions>
        <Button variant="secondary" onPress={onDone} isDisabled={save.isPending}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" isPending={save.isPending}>
          Update value
        </Button>
      </DialogActions>
    </ValidatedForm>
  );
}
