import { useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Pencil,
  RefreshCw,
  RotateCw,
  Trash2,
  X,
} from 'lucide-react';
import { useNavigate, useParams } from 'react-router';
import { ASSET_CATEGORY_LABELS, type AssetDetail } from '@monvora/shared';
import { ConvertedAmount } from '@/components/money/converted';
import { MoneyText } from '@/components/money/money-text';
import { Button, ButtonLink, TextLink } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { InlineAlert, Skeleton, Tag } from '@/components/ui/feedback';
import { useToast } from '@/components/ui/toast';
import { ApiError } from '@/lib/api';
import { formatDate } from '@/lib/dates';
import { useFormat } from '../me/api';
import { useAsset, useAssetArchived, useDeleteAsset, useDeleteValuation } from './api';
import { AssetFormDialog, ValuationDialog } from './asset-forms';
import { useDocumentTitle } from '@/lib/document-title';

export function AssetDetailPage() {
  const { id = '' } = useParams();
  const asset = useAsset(id);
  useDocumentTitle(asset.data?.name ?? 'Asset');
  return (
    <main className="mx-auto w-full max-w-4xl animate-page-in px-4 pb-28 pt-6 sm:px-6 lg:pb-16 lg:pt-10">
      <TextLink href="/app/net-worth" className="inline-flex items-center gap-1.5 text-[13px]">
        <ArrowLeft aria-hidden className="size-3.5" strokeWidth={2} />
        Net worth
      </TextLink>
      {asset.isPending && (
        <div className="mt-6 flex flex-col gap-3" aria-busy="true" aria-label="Loading asset">
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-10 w-full" />
        </div>
      )}
      {asset.isError &&
        (asset.error instanceof ApiError && asset.error.status === 404 ? (
          <div className="mt-6">
            <h1 tabIndex={-1} className="display text-[28px] leading-[1.15] text-ink outline-none">
              Asset not found
            </h1>
            <ButtonLink href="/app/net-worth" variant="secondary" className="mt-4">
              Back to net worth
            </ButtonLink>
          </div>
        ) : (
          <InlineAlert
            tone="danger"
            title="Couldn’t load this asset"
            className="mt-6"
            action={
              <Button size="sm" variant="secondary" onPress={() => void asset.refetch()}>
                <RotateCw aria-hidden className="size-3.5" strokeWidth={2} />
                Retry
              </Button>
            }
          >
            {asset.error.message}
          </InlineAlert>
        ))}
      {asset.data && <Detail asset={asset.data} />}
    </main>
  );
}

function Detail({ asset }: { asset: AssetDetail }) {
  const fmt = useFormat();
  const toast = useToast();
  const navigate = useNavigate();
  const archive = useAssetArchived();
  const remove = useDeleteAsset();
  const removeValue = useDeleteValuation();
  const [editing, setEditing] = useState(false);
  const [valuing, setValuing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const money = { currency: asset.currency, locale: fmt.locale };
  const archived = Boolean(asset.archivedAt);

  async function toggleArchive() {
    try {
      await archive.mutateAsync({ id: asset.id, version: asset.version, archived: !archived });
      toast({ message: archived ? `${asset.name} restored.` : `${asset.name} archived.` });
    } catch (error) {
      toast({ tone: 'danger', message: (error as Error).message });
    }
  }

  return (
    <>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1
            tabIndex={-1}
            className="display flex flex-wrap items-center gap-3 text-[28px] leading-[1.15] text-ink outline-none sm:text-[34px]"
          >
            {asset.name}
            {archived && <Tag>Archived</Tag>}
            {!archived && !asset.includeInNetWorth && <Tag>Not counted</Tag>}
          </h1>
          <p className="mt-1 text-ink-muted">
            {ASSET_CATEGORY_LABELS[asset.category]} · estimated value
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!archived && (
            <Button variant="primary" size="sm" onPress={() => setValuing(true)}>
              <RefreshCw aria-hidden className="size-3.5" strokeWidth={2} />
              Update value
            </Button>
          )}
          <Button variant="secondary" size="sm" onPress={() => setEditing(true)}>
            <Pencil aria-hidden className="size-3.5" strokeWidth={2} />
            Edit
          </Button>
          <Button
            variant="secondary"
            size="sm"
            isPending={archive.isPending}
            onPress={() => void toggleArchive()}
          >
            {archived ? (
              <ArchiveRestore aria-hidden className="size-3.5" strokeWidth={2} />
            ) : (
              <Archive aria-hidden className="size-3.5" strokeWidth={2} />
            )}
            {archived ? 'Restore' : 'Archive'}
          </Button>
          <Button variant="secondary" size="sm" onPress={() => setConfirmDelete(true)}>
            <Trash2 aria-hidden className="size-3.5" strokeWidth={2} />
            Delete
          </Button>
        </div>
      </div>

      <section aria-label="Value" className="mt-8 max-w-xl">
        <div className="flex items-baseline justify-between gap-4">
          <span className="flex items-center gap-2 font-medium text-ink">
            Worth about <Tag>Estimate</Tag>
          </span>
          <span className="display text-[clamp(28px,9vw,40px)] leading-none">
            <MoneyText amount={asset.value} {...money} />
          </span>
        </div>
        {asset.currency !== fmt.currency && (
          <p className="mt-1 text-right">
            <ConvertedAmount amount={asset.baseValue} currency={fmt.currency} locale={fmt.locale} />
          </p>
        )}
        <dl className="mt-6">
          <Row label="Last valued">{formatDate(asset.valuedOn, fmt.dateLocale, 'long')}</Row>
          <Row label="Counts toward net worth">
            {archived ? 'No (archived)' : asset.includeInNetWorth ? 'Yes' : 'No'}
          </Row>
          <Row label="Currency">{asset.currency}</Row>
        </dl>
        {asset.notes && <p className="mt-4 whitespace-pre-line text-ink-muted">{asset.notes}</p>}
        <p className="mt-3 text-xs text-ink-muted">
          This is your own estimate, not a balance. It never moves money or changes an account.
        </p>
      </section>

      <section aria-labelledby="asset-history" className="mt-10">
        <h2 id="asset-history" className="mb-2 display text-[20px] leading-tight text-ink">
          Value history
        </h2>
        <ul className="border-t border-line-strong" aria-label="Values">
          {asset.valuations.map((v, i) => (
            <li
              key={v.id}
              className="flex items-center justify-between gap-3 border-b border-line py-2.5"
            >
              <span className="min-w-0">
                <span className="block text-ink">
                  {formatDate(v.valuedOn, fmt.dateLocale, 'long')}
                  {i === 0 && <span className="text-ink-muted"> · current</span>}
                </span>
                {v.note && <span className="block truncate text-xs text-ink-muted">{v.note}</span>}
              </span>
              <span className="flex items-center gap-2">
                <MoneyText amount={v.value} {...money} className="font-medium" />
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Remove the value of ${formatDate(v.valuedOn, fmt.dateLocale)}`}
                  isDisabled={asset.valuations.length <= 1}
                  isPending={removeValue.isPending && removeValue.variables === v.id}
                  onPress={async () => {
                    try {
                      await removeValue.mutateAsync(v.id);
                      toast({ message: 'Value removed.' });
                    } catch (error) {
                      toast({ tone: 'danger', message: (error as Error).message });
                    }
                  }}
                >
                  <X aria-hidden className="size-4" strokeWidth={1.75} />
                </Button>
              </span>
            </li>
          ))}
        </ul>
        {asset.valuations.length === 1 && (
          <p className="mt-2 text-xs text-ink-muted">
            An asset always keeps at least one value. Update it to record a new one.
          </p>
        )}
      </section>

      <AssetFormDialog isOpen={editing} onOpenChange={setEditing} asset={asset} />
      <ValuationDialog asset={asset} isOpen={valuing} onOpenChange={setValuing} />
      <ConfirmDialog
        isOpen={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete ${asset.name}?`}
        confirmLabel="Delete asset"
        isPending={remove.isPending}
        onConfirm={async () => {
          try {
            await remove.mutateAsync(asset.id);
            toast({ message: `${asset.name} deleted.` });
            navigate('/app/net-worth', { replace: true });
          } catch (error) {
            setConfirmDelete(false);
            toast({ tone: 'danger', message: (error as Error).message });
          }
        }}
      >
        Its value history goes too, and past net worth no longer includes it. To keep the history,
        archive it instead.
      </ConfirmDialog>
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-2.5">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="text-right font-medium text-ink">{children}</dd>
    </div>
  );
}
