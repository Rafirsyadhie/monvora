import { useState, type FormEvent } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Navigate } from 'react-router';
import {
  ACCOUNT_KIND_LABELS,
  ACCOUNT_KINDS,
  accountClassOf,
  completeOnboardingSchema,
  FINANCIAL_GOAL_LABELS,
  FINANCIAL_GOALS,
  todayIn,
  type AccountKind,
  type CurrencyCode,
  type FinancialGoal,
  type MeResponse,
  type NumberLocale,
} from '@monvora/shared';
import { Wordmark } from '@/components/brand/wordmark';
import { AmountInput } from '@/components/money/amount-input';
import { Button } from '@/components/ui/button';
import { Checkbox, SegmentedControl } from '@/components/ui/choice';
import { ComboBox } from '@/components/ui/combobox';
import { DateField } from '@/components/ui/date-field';
import { InlineAlert } from '@/components/ui/feedback';
import { TextField } from '@/components/ui/field';
import { RadioCards } from '@/components/ui/radio-cards';
import { Select, SelectItem } from '@/components/ui/select';
import { AuthSplash } from '@/features/auth/guards';
import { ValidatedForm } from '@/components/ui/validated-form';
import { fieldErrorsFrom } from '@/lib/api';
import { useFormErrors } from '@/lib/use-form-errors';
import { cn } from '@/lib/cn';
import { useCompleteOnboarding, useMe } from '../me/api';
import {
  browserTimeZone,
  currencyOptions,
  numberFormatOptions,
  timeZoneOptions,
  weekStartOptions,
} from '../me/profile-options';
import { ProfileLoadError } from '../shell/require-onboarding';
import { useDocumentTitle } from '@/lib/document-title';

export function OnboardingPage() {
  const me = useMe();
  // Set by the mutation hook (which outlives the wizard) so the redirect can
  // carry the welcome notice.
  const [justCompleted, setJustCompleted] = useState(false);
  const complete = useCompleteOnboarding({ onCompleted: () => setJustCompleted(true) });
  if (me.isPending) return <AuthSplash />;
  if (me.isError) {
    return (
      <ProfileLoadError
        error={me.error}
        onRetry={() => void me.refetch()}
        retrying={me.isFetching}
      />
    );
  }
  if (me.data.profile.onboardingCompletedAt || me.data.profile.isDemo) {
    return (
      <Navigate
        to="/app"
        replace
        state={justCompleted ? { notice: 'onboarding-complete' } : undefined}
      />
    );
  }
  return <OnboardingWizard me={me.data} complete={complete} />;
}

const STEP_TITLES = [
  'Set up your ledger',
  'What brings you here?',
  'Add your first account',
] as const;
const STEP1_FIELDS = new Set([
  'displayName',
  'baseCurrency',
  'numberLocale',
  'timezone',
  'weekStartsOn',
]);

function OnboardingWizard({
  me,
  complete,
}: {
  me: MeResponse;
  complete: ReturnType<typeof useCompleteOnboarding>;
}) {
  const [step, setStep] = useState(0);
  useDocumentTitle(`Set up: ${STEP_TITLES[step]}`);
  const { formRef, errors, setErrors, onFieldInput } = useFormErrors();
  const [failure, setFailure] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState(me.profile.displayName ?? '');
  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>(me.profile.baseCurrency);
  const [numberLocale, setNumberLocale] = useState<NumberLocale>(
    me.profile.numberLocale === 'en-US' ? 'en-US' : 'en-ID',
  );
  const [timezone, setTimezone] = useState(browserTimeZone);
  const [weekStartsOn, setWeekStartsOn] = useState<0 | 1>(me.profile.weekStartsOn === 0 ? 0 : 1);
  const [goals, setGoals] = useState<FinancialGoal[]>(me.preferences.financialGoals);
  const [accountName, setAccountName] = useState('');
  const [accountKind, setAccountKind] = useState<AccountKind>('bank');
  const [amount, setAmount] = useState('');
  const [openingDate, setOpeningDate] = useState(() => todayIn(browserTimeZone()));

  const isLiability = accountClassOf(accountKind) === 'liability';

  function payload() {
    const signed = amount && isLiability && amount !== '0' ? `-${amount}` : amount || '0';
    return {
      displayName,
      baseCurrency,
      numberLocale,
      timezone,
      weekStartsOn,
      financialGoals: goals,
      firstAccount: {
        name: accountName,
        kind: accountKind,
        openingBalance: signed,
        openingDate,
      },
    };
  }

  function validate(forStep: number): boolean {
    const parsed = completeOnboardingSchema.safeParse(payload());
    if (parsed.success) {
      setErrors({});
      return true;
    }
    const found: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const path = issue.path.join('.');
      const key =
        path === 'firstAccount.name'
          ? 'accountName'
          : path.startsWith('firstAccount')
            ? 'amount'
            : path;
      const belongsToStep =
        forStep === 0 ? STEP1_FIELDS.has(key) : forStep === 2 ? !STEP1_FIELDS.has(key) : false;
      if (belongsToStep) found[key] ??= issue.message;
    }
    setErrors(found);
    return Object.keys(found).length === 0;
  }

  function next(event: FormEvent) {
    event.preventDefault();
    setFailure(null);
    if (!validate(step)) return;
    if (step < 2) {
      setStep(step + 1);
      return;
    }
    // On success the page redirects to /app (see OnboardingPage).
    complete.mutate(payload(), {
      onError: (error) => {
        const found = fieldErrorsFrom(error, {
          'firstAccount.name': 'accountName',
          'firstAccount.openingBalance': 'amount',
        });
        setErrors(found);
        if (Object.keys(found).some((k) => STEP1_FIELDS.has(k))) setStep(0);
        setFailure(error.message);
      },
    });
  }

  return (
    <div className="min-h-dvh bg-canvas">
      <header className="mx-auto flex max-w-xl items-center justify-between px-4 pt-6 sm:px-6">
        <Wordmark />
        <span className="text-xs text-ink-muted">
          Step {step + 1} of {STEP_TITLES.length}
        </span>
      </header>
      <main className="mx-auto max-w-xl px-4 pb-16 pt-8 sm:px-6">
        <div className="mb-8 grid grid-cols-3 gap-1.5" aria-hidden>
          {STEP_TITLES.map((_, i) => (
            <span key={i} className={cn('h-1', i <= step ? 'bg-brand' : 'bg-sunken')} />
          ))}
        </div>
        <h1 className="text-balance text-2xl font-semibold tracking-tight text-ink">
          {STEP_TITLES[step]}
        </h1>
        <p className="mt-1.5 text-pretty text-[15px] leading-6 text-ink-muted">
          {step === 0 &&
            'A few details so amounts, dates and budgets look right. You can change most of this later in Settings.'}
          {step === 1 &&
            'Pick anything that applies. It helps Monvora suggest where to start. Optional.'}
          {step === 2 &&
            'Where some of your money is right now, like a bank account or cash. You can add more later.'}
        </p>

        <ValidatedForm
          formRef={formRef}
          errors={errors}
          onFieldInput={onFieldInput}
          onSubmit={next}
          className="mt-8 gap-5"
        >
          {step === 0 && (
            <>
              <TextField
                name="displayName"
                label="Your name"
                value={displayName}
                onChange={setDisplayName}
                autoComplete="name"
                isRequired
              />
              <Select
                label="Base currency"
                description="Totals and budgets use it. It can’t change after your first account, for now."
                selectedKey={baseCurrency}
                onSelectionChange={(key) => key && setBaseCurrency(String(key) as CurrencyCode)}
              >
                {currencyOptions.map((c) => (
                  <SelectItem key={c.id} id={c.id}>
                    {c.label}
                  </SelectItem>
                ))}
              </Select>
              <RadioCards
                label="Number format"
                options={numberFormatOptions}
                value={numberLocale}
                onChange={(v) => setNumberLocale(v as NumberLocale)}
              />
              <ComboBox
                label="Time zone"
                name="timezone"
                description="Decides when your day, week and month begin."
                options={timeZoneOptions()}
                value={timezone}
                onChange={setTimezone}
                errorMessage={errors.timezone}
              />
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-medium text-ink" id="week-start-label">
                  Week starts on
                </span>
                <SegmentedControl
                  label="Week starts on"
                  options={weekStartOptions}
                  value={String(weekStartsOn)}
                  onChange={(v) => setWeekStartsOn(v === '0' ? 0 : 1)}
                  className="self-start"
                />
              </div>
            </>
          )}

          {step === 1 && (
            <fieldset className="flex flex-col border-y border-line py-2">
              <legend className="sr-only">Goals</legend>
              {FINANCIAL_GOALS.map((goal) => (
                <Checkbox
                  key={goal}
                  isSelected={goals.includes(goal)}
                  onChange={(on) =>
                    setGoals((g) => (on ? [...g, goal] : g.filter((x) => x !== goal)))
                  }
                >
                  {FINANCIAL_GOAL_LABELS[goal]}
                </Checkbox>
              ))}
            </fieldset>
          )}

          {step === 2 && (
            <>
              <TextField
                name="accountName"
                label="Account name"
                placeholder="e.g. BCA Payroll"
                value={accountName}
                onChange={setAccountName}
                isRequired
              />
              <Select
                label="Type"
                selectedKey={accountKind}
                onSelectionChange={(key) => key && setAccountKind(String(key) as AccountKind)}
              >
                {ACCOUNT_KINDS.map((kind) => (
                  <SelectItem key={kind} id={kind}>
                    {ACCOUNT_KIND_LABELS[kind]}
                  </SelectItem>
                ))}
              </Select>
              <AmountInput
                key={`${baseCurrency}-${numberLocale}`}
                label={isLiability ? 'Amount owed' : 'Current balance'}
                name="amount"
                currency={baseCurrency}
                locale={numberLocale}
                value={amount}
                onChange={setAmount}
                description={
                  isLiability
                    ? 'What you owe today. Monvora records it as a negative balance.'
                    : 'Leave empty to start from zero.'
                }
                errorMessage={errors.amount}
              />
              <DateField
                label="Balance as of"
                name="openingDate"
                value={openingDate}
                onChange={setOpeningDate}
                isRequired
              />
            </>
          )}

          {failure && Object.keys(errors).length === 0 && (
            <InlineAlert tone="danger" title="Couldn’t finish setup">
              {failure}
            </InlineAlert>
          )}

          <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-5">
            {step > 0 ? (
              <Button
                variant="ghost"
                onPress={() => setStep(step - 1)}
                isDisabled={complete.isPending}
              >
                <ArrowLeft aria-hidden className="size-4" strokeWidth={2} />
                Back
              </Button>
            ) : (
              <span />
            )}
            <Button type="submit" variant="primary" isPending={complete.isPending}>
              {step < 2 ? 'Continue' : 'Finish setup'}
            </Button>
          </div>
        </ValidatedForm>
      </main>
    </div>
  );
}
