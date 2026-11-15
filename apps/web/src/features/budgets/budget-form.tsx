import { useState, type FormEvent } from 'react';
import { RotateCw } from 'lucide-react';
import { CheckboxGroup, FieldError, Label, Text } from 'react-aria-components';
import {
  ALERT_THRESHOLDS,
  BUDGET_PERIOD_LABELS,
  BUDGET_PERIODS,
  createBudgetSchema,
  updateBudgetSchema,
  type BudgetDto,
  type BudgetPeriod,
  type CategoryDto,
} from '@monvora/shared';
import { AmountInput } from '@/components/money/amount-input';
import { Button } from '@/components/ui/button';
import { Checkbox, SegmentedControl } from '@/components/ui/choice';
import { DateField } from '@/components/ui/date-field';
import { InlineAlert, Skeleton } from '@/components/ui/feedback';
import { labelClass, TextField } from '@/components/ui/field';
import { DialogActions, FormDialog } from '@/components/ui/form-dialog';
import { Select, SelectItem } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { ValidatedForm } from '@/components/ui/validated-form';
import { ApiError, fieldErrorsFrom } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useFormErrors } from '@/lib/use-form-errors';
import { useCategories } from '../categories/api';
import { categoryOptions } from '../categories/category-options';
import { useFormat } from '../me/api';
import { useCreateBudget, useUpdateBudget } from './api';
import { PER_PERIOD } from './budget-labels';

const PERIOD_OPTIONS = BUDGET_PERIODS.map((p) => ({ id: p, label: BUDGET_PERIOD_LABELS[p] }));

const UNIT: Record<BudgetPeriod, string> = {
  week: 'week',
  month: 'month',
  year: 'year',
  custom: 'budget',
};

/** "2500000.0000" and "2500000" are the same amount. */
const sameAmount = (a: string, b: string) => {
  const trim = (v: string) => (v.includes('.') ? v.replace(/0+$/, '').replace(/\.$/, '') : v);
  return trim(a) === trim(b);
};

export function BudgetFormDialog({
  isOpen,
  onOpenChange,
  budget,
  onCreated,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  budget?: BudgetDto;
  onCreated?: (budget: BudgetDto) => void;
}) {
  const create = useCreateBudget();
  const update = useUpdateBudget();
  return (
    <FormDialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={budget ? 'Edit budget' : 'New budget'}
      description={budget ? undefined : 'A spending limit for one or more categories.'}
      isPending={create.isPending || update.isPending}
    >
      <BudgetFormLoader
        key={budget?.id ?? 'new'}
        budget={budget}
        create={create}
        update={update}
        onCreated={onCreated}
        onDone={() => onOpenChange(false)}
      />
    </FormDialog>
  );
}

interface FormProps {
  budget?: BudgetDto;
  create: ReturnType<typeof useCreateBudget>;
  update: ReturnType<typeof useUpdateBudget>;
  onCreated?: (budget: BudgetDto) => void;
  onDone: () => void;
}

function BudgetFormLoader(props: FormProps) {
  const categories = useCategories({ includeArchived: true });
  if (categories.isPending) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading form">
        <Skeleton className="h-14" />
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-40" />
      </div>
    );
  }
  if (categories.isError) {
    return (
      <InlineAlert
        tone="danger"
        title="Couldn’t load your categories"
        action={
          <Button size="sm" variant="secondary" onPress={() => void categories.refetch()}>
            <RotateCw aria-hidden className="size-3.5" strokeWidth={2} />
            Retry
          </Button>
        }
      >
        {categories.error.message}
      </InlineAlert>
    );
  }
  return <BudgetForm {...props} categories={categories.data} />;
}

function BudgetForm({
  budget,
  create,
  update,
  onCreated,
  onDone,
  categories,
}: FormProps & { categories: CategoryDto[] }) {
  const fmt = useFormat();
  const toast = useToast();
  const { formRef, errors, setErrors, onFieldInput, clearError } = useFormErrors();
  const [failure, setFailure] = useState<string | null>(null);

  const [name, setName] = useState(budget?.name ?? '');
  const [period, setPeriod] = useState<BudgetPeriod>(budget?.period ?? 'month');
  const [startDate, setStartDate] = useState(budget?.startDate ?? fmt.today);
  const [endDate, setEndDate] = useState(budget?.endDate ?? '');
  const [amount, setAmount] = useState(budget?.current.limit ?? '');
  const [selected, setSelected] = useState<string[]>(budget?.categories.map((c) => c.id) ?? []);
  const [threshold, setThreshold] = useState(budget?.alertThreshold ?? 80);
  const pending = create.isPending || update.isPending;
  const isCustom = period === 'custom';

  const options = categoryOptions(
    categories,
    'expense',
    budget?.categories.map((c) => c.id),
  );
  // A chosen parent already covers its subcategories.
  const coveredByParent = (parentId: string | null) =>
    Boolean(parentId && selected.includes(parentId));

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setFailure(null);
    const categoryIds = selected.filter((id) => {
      const option = options.find((o) => o.id === id);
      return !option || !coveredByParent(option.parentId);
    });
    const missing: Record<string, string> = {};
    if (!amount) missing.amount = 'Enter a limit greater than zero.';
    if (categoryIds.length === 0) missing.categoryIds = 'Choose at least one category.';
    if (Object.keys(missing).length > 0) {
      setErrors(missing);
      return;
    }
    const dates = isCustom ? { startDate, endDate: endDate || undefined } : {};

    try {
      if (budget) {
        const parsed = updateBudgetSchema.safeParse({
          name,
          categoryIds,
          alertThreshold: threshold,
          ...(sameAmount(amount, budget.current.limit) ? {} : { amount }),
          ...dates,
          version: budget.version,
        });
        if (!parsed.success) return showIssues(parsed.error.issues);
        await update.mutateAsync({ id: budget.id, ...parsed.data });
        toast({ message: 'Changes saved.' });
      } else {
        const parsed = createBudgetSchema.safeParse({
          name,
          period,
          categoryIds,
          amount,
          alertThreshold: threshold,
          ...dates,
        });
        if (!parsed.success) return showIssues(parsed.error.issues);
        const created = await create.mutateAsync(parsed.data);
        toast({ message: `${created.name} budget created.` });
        onCreated?.(created);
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

  function showIssues(issues: { path: PropertyKey[]; message: string }[]) {
    const found: Record<string, string> = {};
    for (const issue of issues) found[String(issue.path[0])] ??= issue.message;
    setErrors(found);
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
        placeholder="e.g. Food"
        value={name}
        onChange={setName}
        maxLength={60}
        isRequired
        autoFocus
      />
      {budget ? (
        <p className="-mt-1 text-[13px] text-ink-muted">
          {isCustom ? 'One-off budget.' : `Repeats ${BUDGET_PERIOD_LABELS[period].toLowerCase()}.`}{' '}
          The repeat can’t change after creation, so past results stay comparable.
        </p>
      ) : (
        <div className="flex flex-col gap-1.5">
          <SegmentedControl
            label="Repeats"
            options={PERIOD_OPTIONS}
            value={period}
            onChange={(next) => {
              setPeriod(next as BudgetPeriod);
              clearError('startDate');
              clearError('endDate');
            }}
            className="self-start"
          />
          <p className="text-xs text-ink-muted">
            {isCustom
              ? 'For a single stretch of time, like a trip or a project.'
              : `Starts this ${UNIT[period]} and follows the calendar.`}
          </p>
        </div>
      )}
      {isCustom && (
        <div className="grid gap-4 sm:grid-cols-2">
          <DateField
            label="From"
            name="startDate"
            value={startDate}
            onChange={setStartDate}
            isRequired
          />
          <DateField
            label="To"
            name="endDate"
            value={endDate}
            onChange={setEndDate}
            minValue={startDate || undefined}
            isRequired
          />
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <AmountInput
          label={`Limit ${PER_PERIOD[period]}`}
          name="amount"
          currency={fmt.currency}
          locale={fmt.locale}
          value={amount}
          onChange={setAmount}
          allowZero={false}
          isRequired
          errorMessage={errors.amount}
          description={
            budget && !isCustom
              ? `A new limit applies from this ${UNIT[period]} on. Earlier ones keep theirs.`
              : undefined
          }
        />
        <Select
          label="Warn me at"
          description="Marks the budget as near its limit."
          selectedKey={String(threshold)}
          onSelectionChange={(key) => key && setThreshold(Number(key))}
        >
          {ALERT_THRESHOLDS.map((t) => (
            <SelectItem key={t} id={String(t)}>
              {`${t}% of the limit`}
            </SelectItem>
          ))}
        </Select>
      </div>
      <CheckboxGroup
        name="categoryIds"
        value={selected}
        onChange={(next) => {
          setSelected(next);
          clearError('categoryIds');
        }}
        className="flex flex-col gap-1.5"
      >
        <Label className={labelClass}>Categories</Label>
        <Text slot="description" className="text-xs text-ink-muted">
          Choosing a category includes its subcategories.
        </Text>
        <div className="max-h-60 overflow-y-auto rounded-control border border-line-strong bg-surface px-3 py-1">
          {options.map((o) => {
            const included = coveredByParent(o.parentId);
            return (
              <Checkbox
                key={o.id}
                value={o.id}
                isDisabled={included}
                className={cn(o.parentId && 'pl-6')}
              >
                <span className="truncate">
                  {o.name}
                  {o.archived && <span className="text-ink-muted"> (archived)</span>}
                  {included && <span className="text-ink-muted"> · included</span>}
                </span>
              </Checkbox>
            );
          })}
        </div>
        <FieldError className="text-xs text-negative">{errors.categoryIds}</FieldError>
      </CheckboxGroup>
      {failure && (
        <InlineAlert tone="danger" title="Couldn’t save the budget">
          {failure}
        </InlineAlert>
      )}
      <DialogActions>
        <Button variant="secondary" onPress={onDone} isDisabled={pending}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" isPending={pending}>
          {budget ? 'Save changes' : 'Create budget'}
        </Button>
      </DialogActions>
    </ValidatedForm>
  );
}
