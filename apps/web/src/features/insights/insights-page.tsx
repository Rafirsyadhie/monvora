import {
  ChevronRight,
  CircleCheck,
  Lightbulb,
  RotateCw,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router';
import type { InsightDto, InsightsDto, InsightTone } from '@monvora/shared';
import { Button, TextLink } from '@/components/ui/button';
import { CardLink, cardRowClass } from '@/components/ui/card-link';
import { InlineAlert, Skeleton, Tag } from '@/components/ui/feedback';
import { cn } from '@/lib/cn';
import { useFormat } from '../me/api';
import { Page } from '../shell/app-shell';
import { useInsights } from './api';
import { describeInsight } from './describe';

export const TONES: Record<
  InsightTone,
  { icon: LucideIcon; label: string; tag: 'warning' | 'positive' | 'brand'; color: string }
> = {
  attention: {
    icon: TriangleAlert,
    label: 'Needs attention',
    tag: 'warning',
    color: 'text-warning',
  },
  info: { icon: Lightbulb, label: 'Worth knowing', tag: 'brand', color: 'text-brand' },
  positive: { icon: CircleCheck, label: 'Good news', tag: 'positive', color: 'text-positive' },
};

export function InsightsPage() {
  const insights = useInsights();
  return (
    <Page
      title="Insights"
      description="Patterns in your own records, found by fixed rules. Each one shows exactly what it’s based on."
    >
      {insights.isPending && (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading insights">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      )}
      {insights.isError && (
        <InlineAlert
          tone="danger"
          title="Couldn’t load insights"
          action={
            <Button size="sm" variant="secondary" onPress={() => void insights.refetch()}>
              <RotateCw aria-hidden className="size-3.5" strokeWidth={2} />
              Retry
            </Button>
          }
        >
          {insights.error.message}
        </InlineAlert>
      )}
      {insights.data && <InsightList data={insights.data} />}
    </Page>
  );
}

function InsightList({ data }: { data: InsightsDto }) {
  const { completeMonths, trendsReady } = data.history;
  return (
    <div className="flex flex-col gap-8">
      {!trendsReady && (
        <InlineAlert tone="info" title="More insights come with more history">
          Month-to-month insights compare your last complete month with the three before it, so they
          start once you have 4 complete months of records. You have {completeMonths}{' '}
          {completeMonths === 1 ? 'month' : 'months'} so far. Large expenses, regular payments and
          upcoming shortfalls are checked already.
        </InlineAlert>
      )}
      {data.insights.length === 0 ? (
        trendsReady && (
          <p className="border-t border-line-strong py-6 text-ink-muted">
            Nothing stands out right now: your spending and income are in line with recent months.
          </p>
        )
      ) : (
        <ul className="flex flex-col gap-4" aria-label="Insights">
          {data.insights.map((i) => (
            <li key={i.id}>
              <InsightCard insight={i} data={data} />
            </li>
          ))}
        </ul>
      )}
      <section
        aria-labelledby="insights-about"
        className="border-t border-line pt-4 text-[13px] text-ink-muted"
      >
        <h2 id="insights-about" className="font-medium text-ink">
          How insights work
        </h2>
        <p className="mt-1">
          Monvora checks your records against a fixed set of rules each time you open this page.
          Nothing is guessed or generated: every figure comes from your own transactions, recurring
          payments and balances, transfers between your accounts never count as income or spending,
          and nothing is sent to an AI service. A rule stays quiet until there’s enough history for
          it.
        </p>
      </section>
    </div>
  );
}

export function InsightCard({
  insight,
  data,
  compact,
}: {
  insight: InsightDto;
  data: InsightsDto;
  compact?: boolean;
}) {
  const fmt = useFormat();
  const text = describeInsight(insight, data.currency, fmt.locale, fmt.dateLocale);
  const tone = TONES[insight.tone];
  return (
    <article
      aria-label={text.title}
      className={cn('rounded-control border border-line bg-surface', compact ? 'p-3' : 'p-4')}
    >
      <div className="flex items-start gap-3">
        <tone.icon
          aria-hidden
          className={cn('mt-0.5 size-4 shrink-0', tone.color)}
          strokeWidth={2}
        />
        <div className="min-w-0 flex-1">
          {!compact && (
            <Tag tone={tone.tag} className="mb-1.5">
              {tone.label}
            </Tag>
          )}
          <h3 className="font-medium text-ink">{text.title}</h3>
          <p className="mt-0.5 text-[13px] text-ink-muted">{text.detail}</p>
          {!compact && (
            <details className="group mt-3">
              <summary className="cursor-pointer text-[13px] font-medium text-brand outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
                How this was worked out
              </summary>
              <dl className="mt-2 border-t border-line text-[13px]">
                {text.evidence.map((e) => (
                  <div
                    key={e.label}
                    className="flex justify-between gap-4 border-b border-line py-1.5"
                  >
                    <dt className="text-ink-muted">{e.label}</dt>
                    <dd className="figures text-right text-ink">{e.value}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-2 text-xs text-ink-muted">{text.rule}</p>
              <p className="mt-1 text-xs text-ink-muted">{text.basis}</p>
            </details>
          )}
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
            <TextLink href={insight.href}>
              {insight.rule === 'cash_shortfall' ? 'Open the calendar' : 'See the transactions'}
            </TextLink>
            {text.action && !compact && (
              <TextLink href={text.action.href}>{text.action.label}</TextLink>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

/** One insight on one line; the full working is on the Insights page. */
function InsightLine({ insight, data }: { insight: InsightDto; data: InsightsDto }) {
  const fmt = useFormat();
  const text = describeInsight(insight, data.currency, fmt.locale, fmt.dateLocale);
  const tone = TONES[insight.tone];
  return (
    <li className="border-b border-line">
      <div className={cn(cardRowClass, 'flex items-center gap-3 py-2.5')}>
        <tone.icon aria-hidden className={cn('size-4 shrink-0', tone.color)} strokeWidth={2} />
        <span className="min-w-0 flex-1">
          <CardLink to="/app/insights" className="block truncate font-medium text-ink">
            {text.title}
          </CardLink>
          <span className="block truncate text-xs text-ink-muted">{text.detail}</span>
        </span>
        <ChevronRight
          aria-hidden
          className="size-4 shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5"
        />
      </div>
    </li>
  );
}

/** The top few insights, for the Overview. */
export function InsightsSummary({ limit = 3 }: { limit?: number }) {
  const insights = useInsights();
  const data = insights.data;
  if (!data || data.insights.length === 0) return null;
  return (
    <section aria-labelledby="overview-insights">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id="overview-insights" className="text-base font-semibold text-ink">
          Insights
        </h2>
        <Link
          to="/app/insights"
          className="text-[13px] font-medium text-brand underline-offset-4 hover:underline"
        >
          All insights
        </Link>
      </div>
      <ul className="border-t border-line-strong" aria-label="Top insights">
        {data.insights.slice(0, limit).map((i) => (
          <InsightLine key={i.id} insight={i} data={data} />
        ))}
      </ul>
    </section>
  );
}
