import { useState, type FormEvent } from 'react';
import type { CategoryDto, CategoryKind } from '@monvora/shared';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/choice';
import { InlineAlert } from '@/components/ui/feedback';
import { TextField } from '@/components/ui/field';
import { DialogActions, FormDialog } from '@/components/ui/form-dialog';
import { Select, SelectItem } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { ValidatedForm } from '@/components/ui/validated-form';
import { fieldErrorsFrom } from '@/lib/api';
import { useFormErrors } from '@/lib/use-form-errors';
import { categoryLabel, useCreateCategory, useReassignCategory, useUpdateCategory } from './api';

const TOP_LEVEL = '__top__';

/** Create a category (optionally under a parent), or rename/move an existing one. */
export function CategoryFormDialog({
  isOpen,
  onOpenChange,
  kind,
  all,
  category,
  presetParentId,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  kind: CategoryKind;
  all: CategoryDto[];
  category?: CategoryDto;
  presetParentId?: string;
}) {
  const create = useCreateCategory();
  const update = useUpdateCategory();
  const pending = create.isPending || update.isPending;
  return (
    <FormDialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={
        category
          ? 'Rename or move category'
          : kind === 'income'
            ? 'New income category'
            : 'New expense category'
      }
      isPending={pending}
    >
      <CategoryForm
        key={category?.id ?? `new-${presetParentId ?? ''}`}
        kind={kind}
        all={all}
        category={category}
        presetParentId={presetParentId}
        onDone={() => onOpenChange(false)}
        create={create}
        update={update}
      />
    </FormDialog>
  );
}

function CategoryForm({
  kind,
  all,
  category,
  presetParentId,
  onDone,
  create,
  update,
}: {
  kind: CategoryKind;
  all: CategoryDto[];
  category?: CategoryDto;
  presetParentId?: string;
  onDone: () => void;
  create: ReturnType<typeof useCreateCategory>;
  update: ReturnType<typeof useUpdateCategory>;
}) {
  const toast = useToast();
  const { formRef, errors, setErrors, onFieldInput } = useFormErrors();
  const [failure, setFailure] = useState<string | null>(null);
  const [name, setName] = useState(category?.name ?? '');
  const [parentId, setParentId] = useState(category?.parentId ?? presetParentId ?? TOP_LEVEL);
  const hasChildren = category ? all.some((c) => c.parentId === category.id) : false;
  const parents = all.filter(
    (c) => c.kind === kind && !c.parentId && !c.archivedAt && c.id !== category?.id,
  );

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setFailure(null);
    if (!name.trim()) {
      setErrors({ name: 'Enter a name.' });
      return;
    }
    const parent = parentId === TOP_LEVEL ? null : parentId;
    try {
      if (category) {
        await update.mutateAsync({
          id: category.id,
          version: category.version,
          name: name.trim(),
          ...(parent !== category.parentId && { parentId: parent }),
        });
        toast({ message: 'Category saved.' });
      } else {
        await create.mutateAsync({ name: name.trim(), kind, parentId: parent });
        toast({ message: `${name.trim()} added.` });
      }
      onDone();
    } catch (error) {
      const found = fieldErrorsFrom(error);
      setErrors(found);
      if (Object.keys(found).length === 0) setFailure((error as Error).message);
    }
  }

  return (
    <ValidatedForm
      formRef={formRef}
      errors={errors}
      onFieldInput={onFieldInput}
      onSubmit={onSubmit}
    >
      <TextField name="name" label="Name" value={name} onChange={setName} isRequired autoFocus />
      <Select
        label="Inside"
        isDisabled={hasChildren}
        description={
          hasChildren
            ? 'Has subcategories, so it stays at the top level.'
            : 'Subcategories roll up into their parent in budgets and reports.'
        }
        selectedKey={parentId}
        onSelectionChange={(key) => key && setParentId(String(key))}
        errorMessage={errors.parentId}
      >
        <SelectItem id={TOP_LEVEL}>Top level</SelectItem>
        {parents.map((p) => (
          <SelectItem key={p.id} id={p.id}>
            {p.name}
          </SelectItem>
        ))}
      </Select>
      {failure && (
        <InlineAlert tone="danger" title="Couldn’t save the category">
          {failure}
        </InlineAlert>
      )}
      <DialogActions>
        <Button
          variant="secondary"
          onPress={onDone}
          isDisabled={create.isPending || update.isPending}
        >
          Cancel
        </Button>
        <Button type="submit" variant="primary" isPending={create.isPending || update.isPending}>
          {category ? 'Save' : 'Add category'}
        </Button>
      </DialogActions>
    </ValidatedForm>
  );
}

/** Move all transactions out of a category (and its subcategories). */
export function ReassignDialog({
  category,
  all,
  onOpenChange,
}: {
  category: CategoryDto | null;
  all: CategoryDto[];
  onOpenChange: (open: boolean) => void;
}) {
  const reassign = useReassignCategory();
  const toast = useToast();
  const [target, setTarget] = useState('');
  const [archive, setArchive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  if (!category) return null;
  const childIds = new Set(all.filter((c) => c.parentId === category.id).map((c) => c.id));
  const targets = all.filter(
    (c) => c.kind === category.kind && !c.archivedAt && c.id !== category.id && !childIds.has(c.id),
  );
  const total =
    category.transactionCount +
    all.filter((c) => childIds.has(c.id)).reduce((n, c) => n + c.transactionCount, 0);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!target || !category) {
      setError('Choose where the transactions should go.');
      return;
    }
    try {
      const result = await reassign.mutateAsync({
        id: category.id,
        toCategoryId: target,
        archive: archive && !category.archivedAt,
      });
      toast({ message: `Moved ${result.moved} transaction${result.moved === 1 ? '' : 's'}.` });
      onOpenChange(false);
    } catch (e) {
      setError(fieldErrorsFrom(e).toCategoryId ?? (e as Error).message);
    }
  }

  return (
    <FormDialog
      isOpen
      onOpenChange={onOpenChange}
      title={`Move transactions from ${category.name}`}
      description={`${total} transaction${total === 1 ? '' : 's'} will move. Account balances don’t change.`}
      isPending={reassign.isPending}
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <Select
          label="Move to"
          placeholder="Choose a category"
          selectedKey={target || null}
          onSelectionChange={(key) => {
            setTarget(key ? String(key) : '');
            setError(null);
          }}
          errorMessage={error ?? undefined}
          isInvalid={Boolean(error)}
        >
          {targets.map((c) => (
            <SelectItem key={c.id} id={c.id}>
              {categoryLabel(c, all)}
            </SelectItem>
          ))}
        </Select>
        {!category.archivedAt && (
          <Checkbox isSelected={archive} onChange={setArchive}>
            Archive {category.name} afterwards
          </Checkbox>
        )}
        <DialogActions>
          <Button
            variant="secondary"
            onPress={() => onOpenChange(false)}
            isDisabled={reassign.isPending}
          >
            Cancel
          </Button>
          <Button type="submit" variant="primary" isPending={reassign.isPending}>
            Move transactions
          </Button>
        </DialogActions>
      </form>
    </FormDialog>
  );
}
