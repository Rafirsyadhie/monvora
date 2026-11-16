import { useState } from 'react';
import { ChevronRight, Plus, RotateCw } from 'lucide-react';
import { Link } from 'react-router';
import {
  ACCOUNT_KIND_LABELS,
  ASSET_CATEGORY_LABELS,
  type AccountKind,
  type AssetCategory,
  type AssetDto,
  type CurrencyCode,
  type NetWorthChange,
  type NetWorthDto,
  type NetWorthGroup,
} from '@monvora/shared';
import { ConvertedAmount } from '@/components/money/converted';
import { MoneyText } from '@/components/money/money-text';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/choice';
import { InlineAlert, Skeleton, Tag } from '@/components/ui/feedback';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/dates';
import { signOf } from '@/lib/money';
import { useFormat } from '../me/api';
import { Page } from '../shell/app-shell';
import { useAssets, useNetWorth } from './api';
import { AssetFormDialog } from './asset-forms';
import { NetWorthChart, NetWorthTable } from './networth-chart';

export function NetWorthPage() {
  const [adding, setAdding] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const netWorth = useNetWorth();
  const assets = useAssets({ includeArchived: showArchived });
  const failed = netWorth.isError ? netWorth : assets.isError ? assets : null;
  return (
    <Page
      title="Net worth"
      description="What you own minus what you owe: your account balances, plus your own estimates for things like a house or a car."
      actions={
        <Button variant="primary" onPress={() => setAdding(true)}>
          <Plus aria-hidden className="size-4" strokeWidth={2} />
          Add an asset
        </Button>
      }
    >
      {(netWorth.isPending || assets.isPending) && !failed && (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading net worth">
          <Skeleton className="h-12 w-64" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-52 w-full" />
        </div>
      )}
      {failed && (
        <InlineAlert
          tone="danger"
          title="Couldn’t load your net worth"
          action={
            <Button
              size="sm"
              variant="secondary"
              onPress={() => void Promise.all([netWorth.refetch(), assets.refetch()])}
              isPending={netWorth.isFetching || assets.isFetching}
            >
              <RotateCw aria-hidden className="size-3.5" strokeWidth={2} />
              Retry
            </Button>
          }
        >
          {failed.error?.message}
        </InlineAlert>
      )}
      {netWorth.data && assets.data && (
        <div className="flex flex-col gap-10">
          <Headline data={netWorth.data} />
          <History data={netWorth.data} />
          <Breakdown
            data={netWorth.data}
            assets={assets.data}
            showArchived={showArchived}
            onToggleArchived={() => setShowArchived((v) => !v)}
            onAdd={() => setAdding(true)}
          />
        </div>
      )}
      <AssetFormDialog isOpen={adding} onOpenChange={setAdding} />
    </Page>
  );
}

function Change({
  label,
  change,
  currency,
}: {
  label: string;
  change: NetWorthChange;
  currency: CurrencyCode;
}) {
  const fmt = useFormat();
  const sign = signOf(change.amount);
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-ink-muted">
        {label} {formatDate(change.from, fmt.dateLocale)}
      </dt>
      <dd className="font-semibold">
        {sign === 0 ? (
          <span className="text-ink-muted">No change</span>
        ) : (
          <MoneyText
            amount={change.amount}
            currency={currency}
            locale={fmt.locale}
            sign="always"
            tone={sign > 0 ? 'positive' : 'negative'}
          />
        )}
      </dd>
    </div>
  );
}

function Headline({ data }: { data: NetWorthDto }) {
  const fmt = useFormat();
  const money = { currency: data.currency, locale: fmt.locale };
  const hasEstimates = signOf(data.estimated) !== 0;
  return (
    <section aria-label="Net worth today">
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
        <div>
          <p className="text-ink-muted">Today</p>
          <p className="text-4xl font-semibold tracking-tight">
            <MoneyText
              amount={data.net}
              {...money}
              tone={signOf(data.net) < 0 ? 'negative' : 'plain'}
            />
          </p>
        </div>
        {(data.change.month || data.change.year) && (
          <dl className="flex gap-8">
            {data.change.month && (
              <Change label="Since" change={data.change.month} currency={data.currency} />
            )}
            {data.change.year && (
              <Change label="Since" change={data.change.year} currency={data.currency} />
            )}
          </dl>
        )}
      </div>
      <dl className="mt-5 grid border-y border-line-strong sm:grid-cols-3 sm:divide-x sm:divide-line">
        <Figure label="In accounts">
          <MoneyText amount={data.inAccounts} {...money} />
        </Figure>
        <Figure
          label={
            <span className="inline-flex items-center gap-1.5">
              Estimated assets <Tag>Estimate</Tag>
            </span>
          }
        >
          <MoneyText amount={data.estimated} {...money} tone={hasEstimates ? 'plain' : 'muted'} />
        </Figure>
        <Figure label="Owed">
          <MoneyText amount={data.liabilities} {...money} />
        </Figure>
      </dl>
      <p className="mt-2 text-xs text-ink-muted">
        Account balances come from your records. Estimated assets are values you enter; update them
        when what they’re worth changes.
        {data.rateDate && (
          <>
            {' '}
            Other currencies use ECB reference rates of {formatDate(data.rateDate, fmt.dateLocale)}.
          </>
        )}
      </p>
      {data.unconvertedCount > 0 && (
        <InlineAlert tone="warning" title="Not everything is counted" className="mt-4">
          {data.unconvertedCount === 1 ? 'One item is' : `${data.unconvertedCount} items are`} left
          out because no exchange rate is available right now. Nothing is guessed; it will count
          once a rate is published.
        </InlineAlert>
      )}
    </section>
  );
}

function Figure({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-2.5 last:border-b-0 sm:flex-col sm:gap-1 sm:border-b-0 sm:px-4 sm:py-3 sm:first:pl-0">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="text-base font-semibold tracking-tight sm:text-lg">{children}</dd>
    </div>
  );
}

const VIEWS = [
  { id: 'chart', label: 'Chart' },
  { id: 'table', label: 'Table' },
] as const;

function History({ data }: { data: NetWorthDto }) {
  const fmt = useFormat();
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const enough = data.history.length >= 2;
  const props = {
    points: data.history,
    today: data.today,
    currency: data.currency,
    locale: fmt.locale,
    dateLocale: fmt.dateLocale,
  };
  return (
    <section aria-labelledby="networth-history">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="networth-history" className="text-base font-semibold text-ink">
          Over the last year
        </h2>
        {enough && (
          <SegmentedControl
            label="Show history as"
            options={VIEWS}
            value={view}
            onChange={(v) => setView(v as 'chart' | 'table')}
          />
        )}
      </div>
      {!enough ? (
        <p className="border-t border-line-strong py-6 text-ink-muted">
          Your history builds up month by month. The first point appears at the end of this month.
        </p>
      ) : view === 'chart' ? (
        <NetWorthChart {...props} />
      ) : (
        <NetWorthTable {...props} />
      )}
      {enough && (
        <p className="mt-2 text-xs text-ink-muted">
          Each point is a month end. Estimates use the latest value on that date; other currencies
          use that date’s ECB rate.
        </p>
      )}
    </section>
  );
}

function Breakdown({
  data,
  assets,
  showArchived,
  onToggleArchived,
  onAdd,
}: {
  data: NetWorthDto;
  assets: AssetDto[];
  showArchived: boolean;
  onToggleArchived: () => void;
  onAdd: () => void;
}) {
  const active = assets.filter((a) => !a.archivedAt);
  const archived = assets.filter((a) => a.archivedAt);
  // Estimates not counted toward net worth are still listed (as not counted).
  const groups: NetWorthGroup[] = [...data.groups];
  if (active.length > 0 && !groups.some((g) => g.key === 'estimates')) {
    const owed = groups.findIndex((g) => g.key === 'owed');
    groups.splice(owed === -1 ? groups.length : owed, 0, {
      key: 'estimates',
      label: 'Estimated assets',
      total: '0',
      items: [],
    });
  }
  return (
    <section aria-labelledby="networth-breakdown">
      <h2 id="networth-breakdown" className="mb-3 text-base font-semibold text-ink">
        What it’s made of
      </h2>
      <div className="flex flex-col gap-6">
        {groups.map((g) => (
          <Group key={g.key} group={g} currency={data.currency} assets={active} />
        ))}
        {active.length === 0 && (
          <div className="border-t border-line-strong pt-4">
            <p className="font-medium text-ink">Own a home, a vehicle or valuables?</p>
            <p className="mt-1 max-w-md text-ink-muted">
              Add an estimate of what it’s worth so your net worth includes it. It stays separate
              from your account balances.
            </p>
            <Button variant="secondary" size="sm" className="mt-3" onPress={onAdd}>
              <Plus aria-hidden className="size-3.5" strokeWidth={2} />
              Add an asset
            </Button>
          </div>
        )}
        {showArchived && archived.length > 0 && (
          <section aria-labelledby="networth-archived">
            <h3 id="networth-archived" className="mb-1 text-xs font-medium text-ink-muted">
              Archived assets
            </h3>
            <ul className="border-t border-line-strong opacity-80">
              {archived.map((a) => (
                <AssetRow key={a.id} asset={a} />
              ))}
            </ul>
          </section>
        )}
        {showArchived && archived.length === 0 && (
          <p className="text-xs text-ink-muted">No archived assets.</p>
        )}
        <div>
          <Button variant="ghost" size="sm" onPress={onToggleArchived}>
            {showArchived ? 'Hide archived assets' : 'Show archived assets'}
          </Button>
        </div>
      </div>
    </section>
  );
}

function Group({
  group,
  currency,
  assets,
}: {
  group: NetWorthGroup;
  currency: CurrencyCode;
  assets: AssetDto[];
}) {
  const fmt = useFormat();
  const id = `networth-group-${group.key}`;
  return (
    <section aria-labelledby={id}>
      <div className="flex items-baseline justify-between gap-4 border-b border-line-strong pb-1.5">
        <h3 id={id} className="flex items-center gap-2 font-medium text-ink">
          {group.label}
          {group.key === 'estimates' && <Tag>Estimate</Tag>}
        </h3>
        <MoneyText
          amount={group.total}
          currency={currency}
          locale={fmt.locale}
          className="font-semibold"
        />
      </div>
      <ul aria-label={group.label}>
        {group.key === 'estimates'
          ? assets.map((a) => <AssetRow key={a.id} asset={a} />)
          : group.items.map((item) => (
              <li key={item.id} className="border-b border-line">
                <RowLink
                  to={`/app/accounts/${item.id}`}
                  name={item.name}
                  detail={ACCOUNT_KIND_LABELS[item.kind as AccountKind]}
                  value={item.value}
                  baseValue={item.baseValue}
                  currency={item.currency}
                  base={currency}
                />
              </li>
            ))}
      </ul>
    </section>
  );
}

function AssetRow({ asset }: { asset: AssetDto }) {
  const fmt = useFormat();
  const counted = asset.includeInNetWorth && !asset.archivedAt;
  return (
    <li className="border-b border-line">
      <RowLink
        to={`/app/net-worth/assets/${asset.id}`}
        label={`${asset.name}, estimated asset`}
        name={asset.name}
        tag={!asset.includeInNetWorth && !asset.archivedAt ? 'Not counted' : undefined}
        detail={`${ASSET_CATEGORY_LABELS[asset.category as AssetCategory]} · valued ${formatDate(asset.valuedOn, fmt.dateLocale)}`}
        value={asset.value}
        baseValue={asset.baseValue}
        currency={asset.currency}
        base={fmt.currency}
        muted={!counted}
      />
    </li>
  );
}

function RowLink({
  to,
  label,
  name,
  tag,
  detail,
  value,
  baseValue,
  currency,
  base,
  muted,
}: {
  to: string;
  label?: string;
  name: string;
  tag?: string;
  detail: string;
  value: string;
  baseValue: string | null;
  currency: CurrencyCode;
  base: CurrencyCode;
  muted?: boolean;
}) {
  const fmt = useFormat();
  return (
    <Link
      to={to}
      aria-label={label}
      className="group -mx-2 flex items-center justify-between gap-4 rounded-control px-2 py-2.5 outline-none transition-colors duration-150 hover:bg-sunken focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
    >
      <span className="min-w-0">
        <span className="flex items-center gap-2">
          <span className="truncate text-ink">{name}</span>
          {tag && <Tag>{tag}</Tag>}
        </span>
        <span className="block truncate text-xs text-ink-muted">{detail}</span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <span className="flex flex-col items-end">
          <MoneyText
            amount={value}
            currency={currency}
            locale={fmt.locale}
            tone={muted ? 'muted' : 'plain'}
            className={cn('text-[13px]', !muted && 'font-medium')}
          />
          {currency !== base && (
            <ConvertedAmount amount={baseValue} currency={base} locale={fmt.locale} />
          )}
        </span>
        <ChevronRight
          aria-hidden
          className="size-4 text-ink-subtle transition-transform group-hover:translate-x-0.5"
        />
      </span>
    </Link>
  );
}
