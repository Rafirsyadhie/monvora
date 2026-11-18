import { useState, type FormEvent } from 'react';
import {
  FINANCIAL_GOAL_LABELS,
  FINANCIAL_GOALS,
  updateMeSchema,
  type CurrencyCode,
  type FinancialGoal,
  type NumberLocale,
  type ThemePreference,
  type UpdateMeInput,
} from '@monvora/shared';
import { Button } from '@/components/ui/button';
import { Checkbox, SegmentedControl } from '@/components/ui/choice';
import { ComboBox } from '@/components/ui/combobox';
import { TextField } from '@/components/ui/field';
import { RadioCards } from '@/components/ui/radio-cards';
import { Select, SelectItem } from '@/components/ui/select';
import { useSession } from '@/features/auth/auth-provider';
import { ValidatedForm } from '@/components/ui/validated-form';
import { fieldErrorsFrom } from '@/lib/api';
import { useFormErrors } from '@/lib/use-form-errors';
import { setThemePreference } from '@/lib/theme';
import { useProfile, useUpdateMe } from '../me/api';
import {
  currencyOptions,
  numberFormatOptions,
  timeZoneOptions,
  weekStartOptions,
} from '../me/profile-options';
import { Page } from '../shell/app-shell';
import { SettingsTabs } from './settings-tabs';

/** One settings group: title and explanation on the left, its own form on the right. */
function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="grid gap-4 border-t border-line py-8 md:grid-cols-[14rem_minmax(0,1fr)] md:gap-10">
      <div>
        <h2 className="display text-[17px] leading-tight text-ink">{title}</h2>
        <p className="mt-1 text-[13px] text-ink-muted">{description}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

/** Saves a partial update; shows field errors, a failure or a short confirmation. */
function useSectionSave() {
  const update = useUpdateMe();
  const { formRef, errors, setErrors, onFieldInput } = useFormErrors();
  const [status, setStatus] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  async function save(input: UpdateMeInput) {
    setStatus(null);
    const parsed = updateMeSchema.safeParse(input);
    if (!parsed.success) {
      const found: Record<string, string> = {};
      for (const i of parsed.error.issues) found[String(i.path[0] ?? 'form')] ??= i.message;
      setErrors(found);
      return false;
    }
    setErrors({});
    try {
      await update.mutateAsync(parsed.data);
      setStatus({ tone: 'success', text: 'Saved.' });
      return true;
    } catch (error) {
      setErrors(fieldErrorsFrom(error));
      setStatus({ tone: 'danger', text: (error as Error).message });
      return false;
    }
  }
  const formProps = { formRef, errors, onFieldInput };
  return { save, errors, formProps, status, pending: update.isPending };
}

function SaveRow({
  pending,
  status,
}: {
  pending: boolean;
  status: { tone: 'success' | 'danger'; text: string } | null;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 pt-1">
      <Button type="submit" variant="secondary" size="sm" isPending={pending}>
        Save
      </Button>
      <span
        role="status"
        className={status?.tone === 'danger' ? 'text-xs text-negative' : 'text-xs text-ink-muted'}
      >
        {status?.text}
      </span>
    </div>
  );
}

function ProfileSection() {
  const { profile } = useProfile();
  const session = useSession();
  const [name, setName] = useState(profile.displayName ?? '');
  const { save, formProps, status, pending } = useSectionSave();
  return (
    <Section title="Profile" description="How Monvora addresses you.">
      <ValidatedForm
        {...formProps}
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void save({ displayName: name });
        }}
        className="flex max-w-md flex-col gap-4"
      >
        <TextField
          name="displayName"
          label="Name"
          value={name}
          onChange={setName}
          autoComplete="name"
        />
        {!profile.isDemo && (
          <TextField
            label="Email"
            value={session.user.email ?? ''}
            isDisabled
            description="Used to sign in. Changing it isn’t available yet."
          />
        )}
        <SaveRow pending={pending} status={status} />
      </ValidatedForm>
    </Section>
  );
}

function RegionalSection() {
  const { profile, capabilities } = useProfile();
  const [currency, setCurrency] = useState<CurrencyCode>(profile.baseCurrency);
  const [locale, setLocale] = useState<NumberLocale>(
    profile.numberLocale === 'en-US' ? 'en-US' : 'en-ID',
  );
  const [timezone, setTimezone] = useState(profile.timezone);
  const [weekStartsOn, setWeekStartsOn] = useState<0 | 1>(profile.weekStartsOn === 0 ? 0 : 1);
  const { save, errors, formProps, status, pending } = useSectionSave();
  return (
    <Section
      title="Regional"
      description="Currency, number format and when your days, weeks and months begin."
    >
      <ValidatedForm
        {...formProps}
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void save({
            ...(capabilities.canChangeBaseCurrency && { baseCurrency: currency }),
            numberLocale: locale,
            timezone,
            weekStartsOn,
          });
        }}
        className="flex max-w-md flex-col gap-5"
      >
        <Select
          label="Base currency"
          isDisabled={!capabilities.canChangeBaseCurrency}
          description={
            capabilities.canChangeBaseCurrency
              ? 'Totals and budgets use it.'
              : 'Fixed once you have accounts. Multi-currency support arrives in a later update.'
          }
          selectedKey={currency}
          onSelectionChange={(key) => key && setCurrency(String(key) as CurrencyCode)}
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
          value={locale}
          onChange={(v) => setLocale(v as NumberLocale)}
        />
        <ComboBox
          label="Time zone"
          name="timezone"
          options={timeZoneOptions()}
          value={timezone}
          onChange={setTimezone}
          errorMessage={errors.timezone}
        />
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-ink">Week starts on</span>
          <SegmentedControl
            label="Week starts on"
            options={weekStartOptions}
            value={String(weekStartsOn)}
            onChange={(v) => setWeekStartsOn(v === '0' ? 0 : 1)}
            className="self-start"
          />
        </div>
        <SaveRow pending={pending} status={status} />
      </ValidatedForm>
    </Section>
  );
}

const THRESHOLDS = [50, 60, 70, 75, 80, 85, 90, 95, 100];

function BudgetSection() {
  const { preferences } = useProfile();
  const [threshold, setThreshold] = useState(preferences.budgetAlertThreshold);
  const { save, formProps, status, pending } = useSectionSave();
  return (
    <Section title="Budget alerts" description="When a budget line is marked “Near limit”.">
      <ValidatedForm
        {...formProps}
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void save({ budgetAlertThreshold: threshold });
        }}
        className="flex max-w-md flex-col gap-4"
      >
        <Select
          label="Warn me at"
          selectedKey={String(threshold)}
          onSelectionChange={(key) => key && setThreshold(Number(key))}
        >
          {THRESHOLDS.map((t) => (
            <SelectItem key={t} id={String(t)}>
              {`${t}% of a limit`}
            </SelectItem>
          ))}
        </Select>
        <SaveRow pending={pending} status={status} />
      </ValidatedForm>
    </Section>
  );
}

function AppearanceSection() {
  const { preferences } = useProfile();
  const update = useUpdateMe();
  const [theme, setTheme] = useState<ThemePreference>(preferences.theme);
  return (
    <Section
      title="Appearance"
      description="Applies right away and follows your account to other devices."
    >
      <SegmentedControl
        label="Theme"
        options={[
          { id: 'system', label: 'System' },
          { id: 'light', label: 'Light' },
          { id: 'dark', label: 'Dark' },
        ]}
        value={theme}
        onChange={(v) => {
          const next = v as ThemePreference;
          setTheme(next);
          setThemePreference(next);
          update.mutate({ theme: next });
        }}
      />
      {update.isError && (
        <p role="status" className="mt-2 text-xs text-negative">
          Couldn’t save to your account; the theme still applies on this device.
        </p>
      )}
    </Section>
  );
}

function GoalsSection() {
  const { preferences } = useProfile();
  const [goals, setGoals] = useState<FinancialGoal[]>(preferences.financialGoals);
  const { save, formProps, status, pending } = useSectionSave();
  return (
    <Section title="Goals" description="What you told Monvora you want to focus on.">
      <ValidatedForm
        {...formProps}
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void save({ financialGoals: goals });
        }}
        className="flex max-w-md flex-col gap-3"
      >
        <div className="flex flex-col border-y border-line py-1">
          {FINANCIAL_GOALS.map((goal) => (
            <Checkbox
              key={goal}
              isSelected={goals.includes(goal)}
              onChange={(on) => setGoals((g) => (on ? [...g, goal] : g.filter((x) => x !== goal)))}
            >
              {FINANCIAL_GOAL_LABELS[goal]}
            </Checkbox>
          ))}
        </div>
        <SaveRow pending={pending} status={status} />
      </ValidatedForm>
    </Section>
  );
}

export function SettingsPage() {
  return (
    <Page title="Settings" description="Your profile and preferences.">
      <SettingsTabs />
      <ProfileSection />
      <RegionalSection />
      <BudgetSection />
      <AppearanceSection />
      <GoalsSection />
    </Page>
  );
}
