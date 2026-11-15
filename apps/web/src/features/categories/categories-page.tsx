import { useState } from 'react';
import { Plus, RotateCw } from 'lucide-react';
import type { CategoryDto, CategoryKind } from '@monvora/shared';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/choice';
import { ConfirmDialog } from '@/components/ui/dialog';
import { InlineAlert, Skeleton, Tag } from '@/components/ui/feedback';
import { ActionMenu, ActionMenuItem } from '@/components/ui/menu';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/lib/cn';
import { Page } from '../shell/app-shell';
import { SettingsTabs } from '../settings/settings-tabs';
import { categoryTree, useCategories, useDeleteCategory, useSetCategoryArchived } from './api';
import { CategoryFormDialog, ReassignDialog } from './category-dialogs';

type Dialog =
  | { type: 'create'; parentId?: string }
  | { type: 'edit'; category: CategoryDto }
  | { type: 'reassign'; category: CategoryDto }
  | { type: 'archive'; category: CategoryDto }
  | { type: 'delete'; category: CategoryDto }
  | null;

export function CategoriesPage() {
  const [kind, setKind] = useState<CategoryKind>('expense');
  const [showArchived, setShowArchived] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const categories = useCategories({ includeArchived: true });
  const setArchived = useSetCategoryArchived();
  const remove = useDeleteCategory();
  const toast = useToast();

  const all = categories.data ?? [];
  const ofKind = all.filter((c) => c.kind === kind);
  const archivedCount = ofKind.filter((c) => c.archivedAt).length;
  const tree = categoryTree(showArchived ? ofKind : ofKind.filter((c) => !c.archivedAt));

  async function archiveNow(category: CategoryDto, archived: boolean) {
    try {
      const next = await setArchived.mutateAsync({
        id: category.id,
        version: category.version,
        archived,
      });
      toast({
        message: archived ? `${category.name} archived.` : `${category.name} restored.`,
        action: archived
          ? {
              label: 'Undo',
              onAction: () =>
                setArchived.mutate({ id: next.id, version: next.version, archived: false }),
            }
          : undefined,
      });
    } catch (error) {
      toast({ tone: 'danger', message: (error as Error).message });
    }
  }

  function requestArchive(category: CategoryDto) {
    const activeChildren = all.filter((c) => c.parentId === category.id && !c.archivedAt);
    if (activeChildren.length > 0) setDialog({ type: 'archive', category });
    else void archiveNow(category, true);
  }

  function renderRow(category: CategoryDto, depth: 0 | 1) {
    const children = all.filter((c) => c.parentId === category.id);
    const totalTransactions =
      category.transactionCount + children.reduce((n, c) => n + c.transactionCount, 0);
    const canDelete = category.transactionCount === 0 && children.length === 0;
    return (
      <li
        key={category.id}
        className={cn(
          'flex items-center justify-between gap-3 border-b border-line py-2.5',
          depth === 1 && 'pl-6',
        )}
      >
        <div className="min-w-0">
          <p
            className={cn(
              'flex items-center gap-2 truncate',
              depth === 0 ? 'font-medium text-ink' : 'text-ink',
            )}
          >
            {category.name}
            {category.archivedAt && <Tag>Archived</Tag>}
          </p>
          <p className="text-xs text-ink-muted">
            {category.transactionCount === 0
              ? 'No transactions'
              : `${category.transactionCount} transaction${category.transactionCount === 1 ? '' : 's'}`}
          </p>
        </div>
        <ActionMenu label={`Actions for ${category.name}`}>
          <ActionMenuItem onAction={() => setDialog({ type: 'edit', category })}>
            Rename or move
          </ActionMenuItem>
          {depth === 0 && !category.archivedAt && (
            <ActionMenuItem onAction={() => setDialog({ type: 'create', parentId: category.id })}>
              Add subcategory
            </ActionMenuItem>
          )}
          {totalTransactions > 0 && (
            <ActionMenuItem onAction={() => setDialog({ type: 'reassign', category })}>
              Move transactions…
            </ActionMenuItem>
          )}
          {category.archivedAt ? (
            <ActionMenuItem onAction={() => void archiveNow(category, false)}>
              Restore
            </ActionMenuItem>
          ) : (
            <ActionMenuItem onAction={() => requestArchive(category)}>Archive</ActionMenuItem>
          )}
          <ActionMenuItem
            danger
            isDisabled={!canDelete}
            onAction={() => setDialog({ type: 'delete', category })}
          >
            {canDelete ? 'Delete' : 'Delete (in use)'}
          </ActionMenuItem>
        </ActionMenu>
      </li>
    );
  }

  return (
    <Page title="Settings" description="Your profile and preferences.">
      <SettingsTabs />
      <div className="flex flex-wrap items-center justify-between gap-3 py-6">
        <SegmentedControl
          label="Category kind"
          options={[
            { id: 'expense', label: 'Expenses' },
            { id: 'income', label: 'Income' },
          ]}
          value={kind}
          onChange={(v) => setKind(v as CategoryKind)}
        />
        <Button variant="primary" size="sm" onPress={() => setDialog({ type: 'create' })}>
          <Plus aria-hidden className="size-4" strokeWidth={2} />
          New category
        </Button>
      </div>
      <p className="-mt-2 mb-4 max-w-xl text-[13px] text-ink-muted">
        Archiving hides a category from new transactions but keeps every past transaction filed
        under it.
      </p>

      {categories.isPending && (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading categories">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      )}
      {categories.isError && (
        <InlineAlert
          tone="danger"
          title="Couldn’t load categories"
          action={
            <Button
              size="sm"
              variant="secondary"
              onPress={() => void categories.refetch()}
              isPending={categories.isFetching}
            >
              <RotateCw aria-hidden className="size-3.5" strokeWidth={2} />
              Retry
            </Button>
          }
        >
          {categories.error.message}
        </InlineAlert>
      )}
      {categories.data && (
        <>
          {tree.length === 0 ? (
            <p className="border-y border-line py-8 text-center text-ink-muted">
              No {kind} categories yet.
            </p>
          ) : (
            <ul
              aria-label={kind === 'income' ? 'Income categories' : 'Expense categories'}
              className="border-t border-line-strong"
            >
              {tree.map((top) => [
                renderRow(top, 0),
                ...top.children
                  .filter((c) => showArchived || !c.archivedAt)
                  .map((child) => renderRow(child, 1)),
              ])}
            </ul>
          )}
          {archivedCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="mt-4"
              onPress={() => setShowArchived((v) => !v)}
              aria-expanded={showArchived}
            >
              {showArchived ? 'Hide archived' : `Show archived (${archivedCount})`}
            </Button>
          )}
        </>
      )}

      <CategoryFormDialog
        isOpen={dialog?.type === 'create' || dialog?.type === 'edit'}
        onOpenChange={(open) => !open && setDialog(null)}
        kind={kind}
        all={all}
        category={dialog?.type === 'edit' ? dialog.category : undefined}
        presetParentId={dialog?.type === 'create' ? dialog.parentId : undefined}
      />
      {dialog?.type === 'reassign' && (
        <ReassignDialog
          category={dialog.category}
          all={all}
          onOpenChange={(open) => !open && setDialog(null)}
        />
      )}
      <ConfirmDialog
        isOpen={dialog?.type === 'archive'}
        onOpenChange={(open) => !open && setDialog(null)}
        title={dialog?.type === 'archive' ? `Archive ${dialog.category.name}?` : ''}
        confirmLabel="Archive"
        isPending={setArchived.isPending}
        onConfirm={async () => {
          if (dialog?.type !== 'archive') return;
          await archiveNow(dialog.category, true);
          setDialog(null);
        }}
      >
        Its subcategories will be archived too. Past transactions keep their categories.
      </ConfirmDialog>
      <ConfirmDialog
        isOpen={dialog?.type === 'delete'}
        onOpenChange={(open) => !open && setDialog(null)}
        title={dialog?.type === 'delete' ? `Delete ${dialog.category.name}?` : ''}
        confirmLabel="Delete category"
        isPending={remove.isPending}
        onConfirm={async () => {
          if (dialog?.type !== 'delete') return;
          try {
            await remove.mutateAsync(dialog.category.id);
            toast({ message: `${dialog.category.name} deleted.` });
          } catch (error) {
            toast({ tone: 'danger', message: (error as Error).message });
          }
          setDialog(null);
        }}
      >
        It has no transactions. This can’t be undone.
      </ConfirmDialog>
    </Page>
  );
}
