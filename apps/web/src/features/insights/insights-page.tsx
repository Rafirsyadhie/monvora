import {
  ChevronRight,
  CircleCheck,
  Lightbulb,
  RotateCw,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import type { InsightDto, InsightsDto, InsightTone } from '@monvora/shared';
import { Button, TextLink } from '@/components/ui/button';
import { CardLink, cardRowClass } from '@/components/ui/card-link';
import { InlineAlert, Skeleton, Tag } from '@/components/ui/feedback';
import { Panel, panelListClass } from '@/components/ui/panel';
import { cn } from '@/lib/cn';
import { useFormat } from '../me/api';
import { Page } from '../shell/app-shell';
import { useInsights } from './api';
import { describeInsight } from './describe';

export const TONES: Record<
  InsightTone,
  {
    icon: LucideIcon;
    label: string;
    tag: 'warning' | 'positive' | 'brand';
    color: string;
    /** The card's edge: the tone at a glance, with the label beside it in words. */
    rail: string;
  }
> = {
  attention: {
    icon: TriangleAlert,
    label: 'Needs attention',
    tag: 'warning',
    color: 'text-warning',
    rail: 'before:bg-warning-mark',
  },
  info: {
    icon: Lightbulb,
    label: 'Worth knowing',
    tag: 'brand',
    color: 'text-brand',
    rail: 'before:bg-brand',
  },
  positive: {
    icon: CircleCheck,
    label: 'Good news',
    tag: 'positive',
    color: 'text-positive',
    rail: 'before:bg-positive',
  },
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
        <div className="flex flex-col gap-3">
          <ToneCounts insights={data.insights} />
          <ul className="flex flex-col gap-3" aria-label="Insights">
            {data.insights.map((i) => (
              <li key={i.id}>
                <InsightCard insight={i} data={data} />
              </li>
            ))}
          </ul>
        </div>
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

/** "2 need attention · 4 worth knowing": what's on the page before reading it. */
function ToneCounts({ insights }: { insights: InsightDto[] }) {
  const order: InsightTone[] = ['attention', 'info', 'positive'];
  const words: Record<InsightTone, [string, string]> = {
    attention: ['needs attention', 'need attention'],
    info: ['worth knowing', 'worth knowing'],
    positive: ['good news', 'good news'],
  };
  const parts = order
    .map((tone) => [tone, insights.filter((i) => i.tone === tone).length] as const)
    .filter(([, n]) => n > 0);
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-muted">
      {parts.map(([tone, n]) => {
        const Icon = TONES[tone].icon;
        return (
          <span key={tone} className="inline-flex items-center gap-1.5">
            <Icon aria-hidden className={cn('size-3.5', TONES[tone].color)} strokeWidth={2} />
            <span className="figures font-medium text-ink">{n}</span> {words[tone][n === 1 ? 0 : 1]}
          </span>
        );
      })}
    </p>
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
      className={cn(
        'relative overflow-hidden rounded-overlay border border-line bg-surface transition-shadow duration-200 hover:shadow-raised',
        "before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:content-['']",
        tone.rail,
        compact ? 'p-3 pl-4' : 'p-4 pl-5 sm:p-5 sm:pl-6',
      )}
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          {!compact && (
            <span className="mb-2 flex items-center gap-2">
              <tone.icon aria-hidden className={cn('size-4', tone.color)} strokeWidth={2} />
              <Tag tone={tone.tag}>{tone.label}</Tag>
            </span>
          )}
          <h3
            className={cn(
              'text-ink',
              compact ? 'font-medium' : 'display text-[19px] leading-snug sm:text-[21px]',
            )}
          >
            {text.title}
          </h3>
          <p className="mt-1 text-[13px] text-ink-muted">{text.detail}</p>
          {!compact && (
            <details className="group mt-3">
              <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-[13px] font-medium text-brand outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand [&::-webkit-details-marker]:hidden">
                <ChevronRight
                  aria-hidden
                  className="size-3.5 transition-transform duration-200 ease-out-strong group-open:rotate-90"
                  strokeWidth={2.25}
                />
                How this was worked out
              </summary>
              <dl className="mt-2 animate-fade-in border-t border-line text-[13px]">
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
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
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

const SOFT: Record<InsightTone, string> = {
  attention: 'bg-warning-soft',
  info: 'bg-brand-soft',
  positive: 'bg-positive-soft',
};

/** One insight on one line; the full working is on the Insights page. */
function InsightLine({ insight, data }: { insight: InsightDto; data: InsightsDto }) {
  const fmt = useFormat();
  const text = describeInsight(insight, data.currency, fmt.locale, fmt.dateLocale);
  const tone = TONES[insight.tone];
  return (
    <li className="border-b border-line">
      <div className={cn(cardRowClass, 'flex items-center gap-3 py-3')}>
        <span
          aria-hidden
          className={cn(
            'flex size-8 shrink-0 items-center justify-center rounded-full',
            SOFT[insight.tone],
          )}
        >
          <tone.icon className={cn('size-4', tone.color)} strokeWidth={2} />
        </span>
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
    <Panel
      id="overview-insights"
      title="Insights"
      link={{ href: '/app/insights', label: 'All insights' }}
    >
      <ul className={panelListClass} aria-label="Top insights">
        {data.insights.slice(0, limit).map((i) => (
          <InsightLine key={i.id} insight={i} data={data} />
        ))}
      </ul>
    </Panel>
  );
}
