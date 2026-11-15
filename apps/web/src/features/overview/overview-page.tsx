import { useLocation } from 'react-router';
import { InlineAlert } from '@/components/ui/feedback';
import { MoneyText } from '@/components/money/money-text';
import { formatDate } from '@/lib/dates';
import { useFormat, useProfile } from '../me/api';
import { Page } from '../shell/app-shell';

const NOTICES: Record<string, string> = {
  'onboarding-complete': 'You’re all set. Your first account and default categories are ready.',
  'email-confirmed': 'Email confirmed. Welcome to Monvora.',
  'password-updated': 'Your password has been updated.',
};

/** Overview. The full statement arrives with transactions (Phase 2, slice 6). */
export function OverviewPage() {
  const { profile } = useProfile();
  const fmt = useFormat();
  const location = useLocation();
  const notice = NOTICES[(location.state as { notice?: string } | null)?.notice ?? ''];
  return (
    <Page
      title={`Hello, ${profile.displayName ?? 'there'}`}
      description={formatDate(fmt.today, fmt.dateLocale, 'long')}
    >
      {notice && <InlineAlert tone="success" title={notice} className="mb-6" />}
      <dl className="max-w-xl border-t border-line-strong">
        {[
          ['Base currency', profile.baseCurrency],
          [
            'Number format',
            <MoneyText key="n" amount="1250000" currency={fmt.currency} locale={fmt.locale} />,
          ],
          ['Time zone', profile.timezone],
        ].map(([label, value]) => (
          <div
            key={String(label)}
            className="flex items-baseline justify-between gap-4 border-b border-line py-3"
          >
            <dt className="text-ink-muted">{label}</dt>
            <dd className="font-medium text-ink">{value}</dd>
          </div>
        ))}
      </dl>
    </Page>
  );
}
