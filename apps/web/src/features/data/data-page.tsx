import { useMemo, useState } from 'react';
import { Check, Download, FileUp, RotateCw, Trash2, Undo2 } from 'lucide-react';
import { DropZone, FileTrigger, isFileDropItem } from 'react-aria-components';
import { Link } from 'react-router';
import {
  CSV_DELIMITER_LABELS,
  CSV_DELIMITERS,
  IMPORT_DATE_FORMATS,
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_ROWS,
  importMappingSchema,
  parseCsv,
  toCsv,
  type CsvDelimiter,
  type ImportMapping,
  type ImportPreview,
  type ImportResult,
} from '@monvora/shared';
import { MoneyText } from '@/components/money/money-text';
import { Button } from '@/components/ui/button';
import { Checkbox, SegmentedControl } from '@/components/ui/choice';
import { DateField } from '@/components/ui/date-field';
import { ConfirmDialog } from '@/components/ui/dialog';
import { InlineAlert, Skeleton, Tag } from '@/components/ui/feedback';
import { TextField } from '@/components/ui/field';
import { Select, SelectItem } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { ApiError, apiDownload, queryString, saveFile } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/dates';
import { useAccounts } from '../accounts/api';
import { useCategories } from '../categories/api';
import { useFormat } from '../me/api';
import { Page } from '../shell/app-shell';
import {
  useCommitImport,
  useCreateProfile,
  useDeleteProfile,
  useImportProfiles,
  useImports,
  usePreviewImport,
  useUndoImport,
} from './api';
import { columnOptions, guessMapping } from './import-guess';

const NONE = '__none__';

interface LoadedFile {
  name: string;
  text: string;
  rows: string[][];
}

export function DataPage() {
  return (
    <Page
      title="Import & export"
      description="Bring in transactions from your bank’s CSV, and take your data with you at any time."
    >
      <div className="flex flex-col gap-12">
        <ImportSection />
        <RecentImports />
        <ExportSection />
      </div>
    </Page>
  );
}

function SectionHeading({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-3">
      <h2 id={id} className="display text-[17px] leading-tight text-ink">
        {title}
      </h2>
      {children && <p className="mt-0.5 text-ink-muted">{children}</p>}
    </div>
  );
}

// ── Import ──────────────────────────────────────────────────────────────────

function ImportSection() {
  const accounts = useAccounts();
  const categories = useCategories();
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [mapping, setMapping] = useState<ImportMapping | null>(null);
  const [defaults, setDefaults] = useState<{ expense: string | null; income: string | null }>({
    expense: null,
    income: null,
  });
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);

  const active = (accounts.data?.accounts ?? []).filter((a) => !a.archivedAt);
  const cats = (categories.data ?? []).filter((c) => !c.archivedAt);
  const account = accountId ?? active[0]?.id ?? null;
  const fallback = {
    expense:
      defaults.expense ??
      cats.find((c) => c.systemKey === 'other_expense')?.id ??
      cats.find((c) => c.kind === 'expense')?.id ??
      null,
    income:
      defaults.income ??
      cats.find((c) => c.systemKey === 'other_income')?.id ??
      cats.find((c) => c.kind === 'income')?.id ??
      null,
  };

  async function choose(files: FileList | null) {
    await load(files?.[0]);
  }

  async function load(chosen: File | undefined) {
    setFileError(null);
    setPreview(null);
    setResult(null);
    if (!chosen) return;
    if (chosen.size > MAX_IMPORT_FILE_BYTES) {
      setFileError('This file is larger than 2 MB. Export a shorter period from your bank.');
      return;
    }
    const text = await chosen.text();
    const { rows, delimiter } = parseCsv(text);
    if (rows.length === 0) {
      setFileError('This file has no rows.');
      return;
    }
    if (rows.length > MAX_IMPORT_ROWS + 1) {
      setFileError(
        `This file has ${rows.length} rows. Import at most ${MAX_IMPORT_ROWS} at a time.`,
      );
      return;
    }
    setFile({ name: chosen.name, text, rows });
    setMapping(guessMapping(rows, delimiter));
  }

  const reset = () => {
    setFile(null);
    setMapping(null);
    setPreview(null);
  };

  return (
    <section aria-labelledby="data-import">
      <SectionHeading id="data-import" title="Import from CSV">
        Most banks and e-wallets can export your history as CSV. You choose how its columns map,
        check every row, and nothing is saved until you confirm.
      </SectionHeading>
      {result && <ImportDone result={result} onDismiss={() => setResult(null)} />}
      {(accounts.isPending || categories.isPending) && <Skeleton className="h-24 w-full" />}
      {accounts.data && categories.data && (
        <div className="flex flex-col gap-6 border-t border-line-strong pt-4">
          <Step n={1} title="Choose the file and account" done={Boolean(file)}>
            <div className="flex flex-col gap-4">
              <Select
                label="Import into"
                className="w-full max-w-xs"
                selectedKey={account}
                onSelectionChange={(key) => {
                  setAccountId(key ? String(key) : null);
                  setPreview(null);
                }}
              >
                {active.map((a) => (
                  <SelectItem key={a.id} id={a.id} textValue={a.name}>
                    {a.name} · {a.currency}
                  </SelectItem>
                ))}
              </Select>
              <DropZone
                aria-label="CSV file"
                getDropOperation={(types) =>
                  types.has('text/csv') ||
                  types.has('text/plain') ||
                  types.has('application/vnd.ms-excel')
                    ? 'copy'
                    : 'cancel'
                }
                onDrop={async (e) => {
                  const item = e.items.find(isFileDropItem);
                  await load(item ? await item.getFile() : undefined);
                }}
                className={cn(
                  'flex flex-col items-center gap-3 rounded-overlay border border-dashed border-line-strong bg-surface px-4 py-7 text-center outline-none transition-colors duration-150',
                  'data-drop-target:border-brand data-drop-target:bg-brand-soft',
                  'data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-brand',
                )}
              >
                <span
                  aria-hidden
                  className="flex size-11 items-center justify-center rounded-full bg-brand-soft text-brand"
                >
                  <FileUp className="size-5" strokeWidth={1.75} />
                </span>
                {file ? (
                  <span className="text-[13px] text-ink">
                    <span className="font-medium">{file.name}</span>
                    <span className="text-ink-muted"> · {file.rows.length} lines</span>
                  </span>
                ) : (
                  <span className="text-[13px] text-ink-muted">
                    Drop your bank’s CSV here, or choose it. Up to 2 MB and {MAX_IMPORT_ROWS} rows.
                  </span>
                )}
                <FileTrigger
                  acceptedFileTypes={['.csv', 'text/csv', 'text/plain']}
                  onSelect={(f) => void choose(f)}
                >
                  <Button variant="secondary" size="sm">
                    {file ? 'Choose another file' : 'Choose a CSV file'}
                  </Button>
                </FileTrigger>
              </DropZone>
            </div>
            {fileError && (
              <InlineAlert tone="danger" title="Couldn’t use this file" className="mt-3">
                {fileError}
              </InlineAlert>
            )}
          </Step>

          {file && mapping && account && fallback.expense && fallback.income && (
            <MappingStep
              file={file}
              mapping={mapping}
              onMapping={(m, reparse) => {
                setMapping(m);
                setPreview(null);
                if (reparse) setFile({ ...file, rows: parseCsv(file.text, m.delimiter).rows });
              }}
              defaults={fallback as { expense: string; income: string }}
              onDefaults={(d) => {
                setDefaults(d);
                setPreview(null);
              }}
              categories={cats}
              accountId={account}
              onPreview={setPreview}
            />
          )}

          {file && mapping && preview && account && (
            <ReviewStep
              key={JSON.stringify(preview.summary) + preview.lines.length}
              preview={preview}
              request={{
                accountId: account,
                fileName: file.name,
                mapping,
                rows: file.rows,
                defaultExpenseCategoryId: fallback.expense!,
                defaultIncomeCategoryId: fallback.income!,
              }}
              onDone={(r) => {
                setResult(r);
                reset();
              }}
            />
          )}
        </div>
      )}
    </section>
  );
}

function Step({
  n,
  title,
  done,
  children,
}: {
  n: number;
  title: string;
  done?: boolean;
  children: React.ReactNode;
}) {
  return (
    // A numbered rail joins the steps, so the import reads as one flow.
    <div className="relative pl-9 before:absolute before:bottom-[-1.5rem] before:left-[11px] before:top-7 before:w-px before:bg-line before:content-[''] last:before:hidden">
      <h3 className="mb-3 flex min-h-6 items-center text-[13px] font-semibold text-ink">
        <span
          aria-hidden
          className={cn(
            'absolute left-0 top-0 flex size-6 items-center justify-center rounded-full text-[11px] transition-colors duration-200',
            done ? 'bg-brand text-brand-ink' : 'border border-line-strong bg-canvas text-ink-muted',
          )}
        >
          {done ? <Check className="size-3.5" strokeWidth={2.5} /> : n}
        </span>
        {title}
      </h3>
      {children}
    </div>
  );
}

function ColumnSelect({
  label,
  value,
  options,
  optional,
  onChange,
  errorMessage,
}: {
  label: string;
  value: string | null;
  options: { id: string; label: string }[];
  optional?: boolean;
  onChange: (v: string | null) => void;
  errorMessage?: string;
}) {
  return (
    <Select
      label={label}
      selectedKey={value ?? (optional ? NONE : null)}
      onSelectionChange={(key) => onChange(key === NONE || key === null ? null : String(key))}
      errorMessage={errorMessage}
      isInvalid={Boolean(errorMessage)}
      placeholder="Choose a column"
    >
      {[...(optional ? [{ id: NONE, label: 'Not in this file' }] : []), ...options].map((o) => (
        <SelectItem key={o.id} id={o.id}>
          {o.label}
        </SelectItem>
      ))}
    </Select>
  );
}

function MappingStep({
  file,
  mapping,
  onMapping,
  defaults,
  onDefaults,
  categories,
  accountId,
  onPreview,
}: {
  file: LoadedFile;
  mapping: ImportMapping;
  onMapping: (m: ImportMapping, reparse?: boolean) => void;
  defaults: { expense: string; income: string };
  onDefaults: (d: { expense: string; income: string }) => void;
  categories: { id: string; name: string; kind: string }[];
  accountId: string;
  onPreview: (p: ImportPreview) => void;
}) {
  const toast = useToast();
  const profiles = useImportProfiles();
  const createProfile = useCreateProfile();
  const deleteProfile = useDeleteProfile();
  const previewImport = usePreviewImport();
  const [profileName, setProfileName] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const options = useMemo(
    () => columnOptions(file.rows, mapping.hasHeader),
    [file.rows, mapping.hasHeader],
  );
  const set = (patch: Partial<ImportMapping>) => onMapping({ ...mapping, ...patch });
  const parsed = importMappingSchema.safeParse(mapping);
  const issue = (field: keyof ImportMapping) =>
    parsed.success ? undefined : parsed.error.issues.find((i) => i.path[0] === field)?.message;

  async function check() {
    setFailure(null);
    if (!parsed.success) return;
    try {
      onPreview(
        await previewImport.mutateAsync({
          accountId,
          fileName: file.name,
          mapping: parsed.data,
          rows: file.rows,
          defaultExpenseCategoryId: defaults.expense,
          defaultIncomeCategoryId: defaults.income,
        }),
      );
    } catch (error) {
      setFailure(error instanceof ApiError ? error.message : 'Something went wrong.');
    }
  }

  async function saveProfile() {
    if (!parsed.success) return;
    try {
      await createProfile.mutateAsync({ name: profileName, mapping: parsed.data });
      toast({ message: `Saved “${profileName.trim()}” for next time.` });
      setProfileName('');
    } catch (error) {
      toast({ tone: 'danger', message: (error as Error).message });
    }
  }

  return (
    <Step n={2} title="Match the columns">
      <div className="mb-4 overflow-x-auto rounded-control border border-line">
        <table className="w-full text-xs">
          <caption className="sr-only">The first lines of {file.name}</caption>
          <tbody>
            {file.rows.slice(0, 5).map((row, r) => (
              <tr
                key={r}
                className={cn(
                  'border-b border-line last:border-b-0',
                  r === 0 && mapping.hasHeader && 'bg-sunken font-medium',
                )}
              >
                {row.slice(0, 12).map((cellText, c) => (
                  <td key={c} className="max-w-48 truncate px-2 py-1.5 text-ink">
                    {cellText}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {(profiles.data?.length ?? 0) > 0 && (
        <div className="mb-4 flex flex-wrap items-end gap-2">
          <Select
            label="Saved profile"
            className="w-64"
            placeholder="Choose a profile"
            selectedKey={null}
            onSelectionChange={(key) => {
              const p = profiles.data!.find((x) => x.id === key);
              if (p) {
                onMapping(p.mapping, p.mapping.delimiter !== mapping.delimiter);
                toast({ message: `Using “${p.name}”.` });
              }
            }}
          >
            {profiles.data!.map((p) => (
              <SelectItem key={p.id} id={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </Select>
          <ul className="flex flex-wrap gap-1.5 pb-1.5" aria-label="Saved profiles">
            {profiles.data!.map((p) => (
              <li key={p.id}>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Delete profile ${p.name}`}
                  onPress={() => deleteProfile.mutate(p.id)}
                >
                  <Trash2 aria-hidden className="size-3.5" strokeWidth={2} />
                  {p.name}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Checkbox
          isSelected={mapping.hasHeader}
          onChange={(v) => set({ hasHeader: v, ...headerReset(v) })}
          className="sm:col-span-2 lg:col-span-3"
        >
          The first row has column names
        </Checkbox>
        <Select
          label="Separator"
          selectedKey={mapping.delimiter}
          onSelectionChange={(key) =>
            key && onMapping({ ...mapping, delimiter: key as CsvDelimiter }, true)
          }
        >
          {CSV_DELIMITERS.map((d) => (
            <SelectItem key={d} id={d}>
              {CSV_DELIMITER_LABELS[d]}
            </SelectItem>
          ))}
        </Select>
        <ColumnSelect
          label="Date column"
          value={mapping.dateColumn}
          options={options}
          onChange={(v) => v && set({ dateColumn: v })}
        />
        <Select
          label="Date format"
          selectedKey={mapping.dateFormat}
          onSelectionChange={(key) =>
            key && set({ dateFormat: key as ImportMapping['dateFormat'] })
          }
        >
          {IMPORT_DATE_FORMATS.map((f) => (
            <SelectItem key={f} id={f}>
              {f}
            </SelectItem>
          ))}
        </Select>
        <SegmentedControl
          label="Amounts"
          className="self-end justify-self-start sm:col-span-2 lg:col-span-3"
          options={[
            { id: 'signed', label: 'One column (+ / −)' },
            { id: 'split', label: 'Money out and money in' },
          ]}
          value={mapping.amountMode}
          onChange={(v) =>
            set(
              v === 'split'
                ? { amountMode: 'split', amountColumn: null }
                : { amountMode: 'signed', debitColumn: null, creditColumn: null },
            )
          }
        />
        {mapping.amountMode === 'signed' ? (
          <>
            <ColumnSelect
              label="Amount column"
              value={mapping.amountColumn}
              options={options}
              onChange={(v) => set({ amountColumn: v })}
              errorMessage={issue('amountColumn')}
            />
            <Select
              label="Negative amounts are"
              selectedKey={mapping.negativeMeans}
              onSelectionChange={(key) =>
                key && set({ negativeMeans: key as 'expense' | 'income' })
              }
            >
              <SelectItem id="expense">Spending</SelectItem>
              <SelectItem id="income">Income</SelectItem>
            </Select>
          </>
        ) : (
          <>
            <ColumnSelect
              label="Money out column"
              value={mapping.debitColumn}
              options={options}
              onChange={(v) => set({ debitColumn: v })}
              errorMessage={issue('debitColumn')}
            />
            <ColumnSelect
              label="Money in column"
              value={mapping.creditColumn}
              options={options}
              onChange={(v) => set({ creditColumn: v })}
              errorMessage={issue('creditColumn')}
            />
          </>
        )}
        <Select
          label="Decimal separator"
          selectedKey={mapping.decimalSeparator}
          onSelectionChange={(key) => key && set({ decimalSeparator: key as '.' | ',' })}
        >
          <SelectItem id=".">Dot (1,234.56)</SelectItem>
          <SelectItem id=",">Comma (1.234,56)</SelectItem>
        </Select>
        <ColumnSelect
          label="Description"
          optional
          value={mapping.descriptionColumn}
          options={options}
          onChange={(v) => set({ descriptionColumn: v })}
        />
        <ColumnSelect
          label="Category"
          optional
          value={mapping.categoryColumn}
          options={options}
          onChange={(v) => set({ categoryColumn: v })}
        />
        <ColumnSelect
          label="Notes"
          optional
          value={mapping.notesColumn}
          options={options}
          onChange={(v) => set({ notesColumn: v })}
        />
        <ColumnSelect
          label="Currency"
          optional
          value={mapping.currencyColumn}
          options={options}
          onChange={(v) => set({ currencyColumn: v })}
        />
        <Select
          label="Spending without a matching category"
          selectedKey={defaults.expense}
          onSelectionChange={(key) => key && onDefaults({ ...defaults, expense: String(key) })}
        >
          {categories
            .filter((c) => c.kind === 'expense')
            .map((c) => (
              <SelectItem key={c.id} id={c.id}>
                {c.name}
              </SelectItem>
            ))}
        </Select>
        <Select
          label="Income without a matching category"
          selectedKey={defaults.income}
          onSelectionChange={(key) => key && onDefaults({ ...defaults, income: String(key) })}
        >
          {categories
            .filter((c) => c.kind === 'income')
            .map((c) => (
              <SelectItem key={c.id} id={c.id}>
                {c.name}
              </SelectItem>
            ))}
        </Select>
      </div>

      <div className="mt-5 flex flex-wrap items-end justify-between gap-4 border-t border-line pt-4">
        <div className="flex flex-wrap items-end gap-2">
          <TextField
            label="Save this mapping as"
            placeholder="e.g. BCA"
            value={profileName}
            onChange={setProfileName}
            maxLength={60}
            className="w-56"
          />
          <Button
            variant="secondary"
            onPress={() => void saveProfile()}
            isDisabled={!profileName.trim() || !parsed.success}
            isPending={createProfile.isPending}
          >
            Save profile
          </Button>
        </div>
        <Button
          variant="primary"
          onPress={() => void check()}
          isDisabled={!parsed.success}
          isPending={previewImport.isPending}
        >
          Check rows
        </Button>
      </div>
      {failure && (
        <InlineAlert tone="danger" title="Couldn’t check the file" className="mt-3">
          {failure}
        </InlineAlert>
      )}
    </Step>
  );
}

/** Switching header mode invalidates column names: start again from positions. */
function headerReset(hasHeader: boolean): Partial<ImportMapping> {
  return hasHeader
    ? {}
    : {
        dateColumn: '#1',
        amountColumn: '#2',
        debitColumn: null,
        creditColumn: null,
        descriptionColumn: null,
        notesColumn: null,
        categoryColumn: null,
        currencyColumn: null,
      };
}

const STATUS = {
  ready: { label: 'Ready', tone: 'positive' },
  duplicate: { label: 'Possible duplicate', tone: 'warning' },
  error: { label: 'Can’t import', tone: 'negative' },
} as const;

function ReviewStep({
  preview,
  request,
  onDone,
}: {
  preview: ImportPreview;
  request: {
    accountId: string;
    fileName: string;
    mapping: ImportMapping;
    rows: string[][];
    defaultExpenseCategoryId: string;
    defaultIncomeCategoryId: string;
  };
  onDone: (r: ImportResult) => void;
}) {
  const fmt = useFormat();
  const toast = useToast();
  const commit = useCommitImport();
  const [chosen, setChosen] = useState(
    () => new Set(preview.lines.filter((l) => l.status === 'ready').map((l) => l.line)),
  );
  const [failure, setFailure] = useState<{ message: string; details: string[] } | null>(null);
  const duplicates = new Set(
    preview.lines.filter((l) => l.status === 'duplicate').map((l) => l.line),
  );
  const errors = preview.lines.filter((l) => l.status === 'error');
  const toggle = (line: number, on: boolean) =>
    setChosen((s) => {
      const next = new Set(s);
      if (on) next.add(line);
      else next.delete(line);
      return next;
    });

  if (preview.mappingErrors.length) {
    return (
      <Step n={3} title="Check and confirm">
        <InlineAlert tone="danger" title="The columns don’t match this file">
          <ul className="list-disc pl-4">
            {preview.mappingErrors.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </InlineAlert>
      </Step>
    );
  }

  function downloadErrors() {
    const rows = [['Line', 'Field', 'Problem', 'Original row']];
    for (const l of errors) {
      for (const e of l.errors)
        rows.push([
          String(l.line),
          e.field,
          e.message,
          (request.rows[l.line - 1] ?? []).join(' | '),
        ]);
    }
    saveFile(new Blob([`\uFEFF${toCsv(rows)}`], { type: 'text/csv' }), 'import-problems.csv');
  }

  async function confirm() {
    setFailure(null);
    try {
      const result = await commit.mutateAsync({
        ...request,
        include: [...chosen],
        confirmDuplicates: [...chosen].filter((n) => duplicates.has(n)),
      });
      toast({
        message: `Imported ${result.imported} ${result.imported === 1 ? 'transaction' : 'transactions'}.`,
      });
      onDone(result);
    } catch (error) {
      if (error instanceof ApiError) {
        setFailure({ message: error.message, details: error.fieldIssues.map((i) => i.message) });
      } else setFailure({ message: 'Something went wrong. Nothing was imported.', details: [] });
    }
  }

  const s = preview.summary;
  return (
    <Step n={3} title="Check and confirm">
      <dl className="mb-3 flex flex-wrap gap-x-6 gap-y-1 text-[13px]" aria-label="Rows">
        <div className="flex gap-1.5">
          <dt className="text-ink-muted">Rows</dt>
          <dd className="font-medium">{s.rows}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt className="text-ink-muted">Ready</dt>
          <dd className="font-medium text-positive">{s.ready}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt className="text-ink-muted">Possible duplicates</dt>
          <dd className="font-medium">{s.duplicates}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt className="text-ink-muted">Can’t import</dt>
          <dd className={cn('font-medium', s.errors > 0 && 'text-negative')}>{s.errors}</dd>
        </div>
      </dl>
      {s.duplicates > 0 && (
        <p className="mb-3 text-xs text-ink-muted">
          Possible duplicates match a transaction already in this account (same date, type and
          amount) or an earlier row of this file. They’re left out unless you tick them.
        </p>
      )}
      {errors.length > 0 && (
        <InlineAlert
          tone="warning"
          title={`${errors.length} ${errors.length === 1 ? 'row' : 'rows'} can’t be imported`}
          className="mb-3"
          action={
            <Button size="sm" variant="secondary" onPress={downloadErrors}>
              <Download aria-hidden className="size-3.5" strokeWidth={2} />
              Download the list
            </Button>
          }
        >
          <ul aria-label="Problems" className="mt-1 flex flex-col gap-0.5">
            {errors.slice(0, 8).map((l) => (
              <li key={l.line}>
                Line {l.line}: {l.errors.map((e) => e.message).join(' ')}
              </li>
            ))}
            {errors.length > 8 && <li>…and {errors.length - 8} more in the list.</li>}
          </ul>
        </InlineAlert>
      )}
      <div className="max-h-[28rem] overflow-auto border-y border-line-strong">
        <table className="w-full text-[13px]">
          <caption className="sr-only">Rows to import</caption>
          <thead className="sticky top-0 bg-canvas">
            <tr className="border-b border-line-strong text-left text-xs text-ink-muted">
              <th scope="col" className="w-10 py-2 pl-1 font-medium">
                <span className="sr-only">Import</span>
              </th>
              <th scope="col" className="py-2 pr-3 font-medium max-sm:hidden">
                Line
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                Date
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                Description
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-medium">
                Amount
              </th>
              <th scope="col" className="py-2 font-medium max-sm:hidden">
                Status
              </th>
            </tr>
          </thead>
          <tbody>
            {preview.lines.map((l) => (
              <tr key={l.line} className="border-b border-line align-top">
                <td className="py-1.5 pl-1">
                  <Checkbox
                    aria-label={`Import line ${l.line}`}
                    isSelected={chosen.has(l.line)}
                    isDisabled={l.status === 'error'}
                    onChange={(on) => toggle(l.line, on)}
                  >
                    {null}
                  </Checkbox>
                </td>
                <td className="figures py-2.5 pr-3 text-ink-muted max-sm:hidden">{l.line}</td>
                <td className="whitespace-nowrap py-2.5 pr-3 text-ink">
                  {l.date ? formatDate(l.date, fmt.dateLocale) : '–'}
                </td>
                <td className="py-2.5 pr-3">
                  <span className="block text-ink">{l.description || '–'}</span>
                  {l.category && (
                    <span className="block text-xs text-ink-muted">
                      {l.category.name}
                      {!l.category.matched && ' (default)'}
                    </span>
                  )}
                  <span className="mt-1 block sm:hidden">
                    <Tag tone={STATUS[l.status].tone}>{STATUS[l.status].label}</Tag>
                    {l.status !== 'ready' && (
                      <span
                        className={cn(
                          'mt-0.5 block text-xs',
                          l.status === 'error' ? 'text-negative' : 'text-ink-muted',
                        )}
                      >
                        {l.status === 'error'
                          ? l.errors.map((e) => e.message).join(' ')
                          : l.duplicateLine
                            ? `Same as line ${l.duplicateLine}`
                            : `Like a transaction on ${formatDate(l.duplicateOf!.date, fmt.dateLocale)}`}
                      </span>
                    )}
                  </span>
                </td>
                <td className="py-2.5 pr-3 text-right">
                  {l.amount && (
                    <MoneyText
                      amount={l.type === 'expense' ? `-${l.amount}` : l.amount}
                      currency={preview.account.currency}
                      locale={fmt.locale}
                      sign={l.type === 'income' ? 'always' : 'auto'}
                      tone={l.type === 'income' ? 'positive' : 'plain'}
                    />
                  )}
                </td>
                <td className="py-2.5 max-sm:hidden">
                  <Tag tone={STATUS[l.status].tone}>{STATUS[l.status].label}</Tag>
                  {l.status === 'duplicate' && (
                    <span className="mt-0.5 block text-xs text-ink-muted">
                      {l.duplicateLine
                        ? `Same as line ${l.duplicateLine}`
                        : `Like “${l.duplicateOf!.description || 'a transaction'}” on ${formatDate(l.duplicateOf!.date, fmt.dateLocale)}`}
                    </span>
                  )}
                  {l.status === 'error' && (
                    <span className="mt-0.5 block text-xs text-negative">
                      {l.errors.map((e) => e.message).join(' ')}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {failure && (
        <InlineAlert tone="danger" title="Nothing was imported" className="mt-3">
          {failure.message}
          {failure.details.length > 0 && (
            <ul className="mt-1 list-disc pl-4">
              {failure.details.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          )}
        </InlineAlert>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-ink-muted">
          Everything is saved together, or not at all. You can undo the whole import afterwards.
        </p>
        <Button
          variant="primary"
          onPress={() => void confirm()}
          isDisabled={chosen.size === 0}
          isPending={commit.isPending}
        >
          Import {chosen.size} {chosen.size === 1 ? 'transaction' : 'transactions'}
        </Button>
      </div>
    </Step>
  );
}

function ImportDone({ result, onDismiss }: { result: ImportResult; onDismiss: () => void }) {
  const toast = useToast();
  const undo = useUndoImport();
  return (
    <InlineAlert
      tone="success"
      title={`Imported ${result.imported} ${result.imported === 1 ? 'transaction' : 'transactions'}`}
      className="mb-4"
      action={
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="secondary"
            isPending={undo.isPending}
            onPress={async () => {
              const r = await undo.mutateAsync(result.batchId);
              toast({ message: `Import undone: ${r.removed} transactions removed.` });
              onDismiss();
            }}
          >
            <Undo2 aria-hidden className="size-3.5" strokeWidth={2} />
            Undo
          </Button>
        </div>
      }
    >
      {result.skipped > 0 &&
        `${result.skipped} ${result.skipped === 1 ? 'row was' : 'rows were'} left out. `}
      <Link to="/app/transactions" className="underline underline-offset-4">
        See transactions
      </Link>
    </InlineAlert>
  );
}

function RecentImports() {
  const fmt = useFormat();
  const toast = useToast();
  const imports = useImports();
  const undo = useUndoImport();
  const [confirming, setConfirming] = useState<string | null>(null);
  const target = imports.data?.find((b) => b.id === confirming);
  if (!imports.data?.length) return null;
  return (
    <section aria-labelledby="data-history">
      <SectionHeading id="data-history" title="Recent imports" />
      <ul className="border-t border-line-strong" aria-label="Recent imports">
        {imports.data.map((b) => (
          <li
            key={b.id}
            className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-2.5"
          >
            <span className="min-w-0">
              <span className="block truncate text-ink">{b.fileName || 'CSV import'}</span>
              <span className="block text-xs text-ink-muted">
                {b.account.name} · {formatDate(b.createdAt.slice(0, 10), fmt.dateLocale)} ·{' '}
                {b.importedCount} of {b.rowCount} rows
                {b.remaining < b.importedCount &&
                  ` · ${b.importedCount - b.remaining} deleted since`}
              </span>
            </span>
            <Button
              variant="secondary"
              size="sm"
              onPress={() => setConfirming(b.id)}
              aria-label={`Undo import ${b.fileName}`}
            >
              <Undo2 aria-hidden className="size-3.5" strokeWidth={2} />
              Undo
            </Button>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        isOpen={Boolean(target)}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={`Undo ${target?.fileName || 'this import'}?`}
        confirmLabel="Undo import"
        isPending={undo.isPending}
        onConfirm={async () => {
          const r = await undo.mutateAsync(target!.id);
          setConfirming(null);
          toast({ message: `Import undone: ${r.removed} transactions removed.` });
        }}
      >
        This removes the {target?.remaining} transactions it added to {target?.account.name},
        including any you’ve edited since. Other transactions aren’t touched.
      </ConfirmDialog>
    </section>
  );
}

// ── Export ──────────────────────────────────────────────────────────────────

function ExportSection() {
  const toast = useToast();
  const accounts = useAccounts({ includeArchived: true });
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [accountId, setAccountId] = useState<string>(NONE);
  const [busy, setBusy] = useState<'csv' | 'json' | null>(null);

  async function download(kind: 'csv' | 'json') {
    setBusy(kind);
    try {
      const path =
        kind === 'csv'
          ? `/api/export/transactions.csv${queryString({ from, to, accountId: accountId === NONE ? undefined : accountId })}`
          : '/api/export/data.json';
      const { blob, filename } = await apiDownload(path);
      saveFile(blob, filename);
      toast({ message: `Downloaded ${filename}.` });
    } catch (error) {
      toast({
        tone: 'danger',
        message: error instanceof ApiError ? error.message : 'The download failed.',
      });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="data-export">
      <SectionHeading id="data-export" title="Export your data" />
      <div className="grid gap-8 border-t border-line-strong pt-4 lg:grid-cols-2">
        <div>
          <h3 className="text-[13px] font-semibold text-ink">Transactions as CSV</h3>
          <p className="mt-1 text-[13px] text-ink-muted">
            One row per transaction, for Excel, Google Sheets or Numbers. Leave the dates empty for
            everything.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <DateField label="From" value={from} onChange={setFrom} maxValue={to || undefined} />
            <DateField label="To" value={to} onChange={setTo} minValue={from || undefined} />
            <Select
              label="Account"
              className="sm:col-span-2"
              selectedKey={accountId}
              onSelectionChange={(key) => key && setAccountId(String(key))}
            >
              {[{ id: NONE, name: 'All accounts' }, ...(accounts.data?.accounts ?? [])].map((a) => (
                <SelectItem key={a.id} id={a.id}>
                  {a.name}
                </SelectItem>
              ))}
            </Select>
          </div>
          <Button
            variant="secondary"
            className="mt-3"
            onPress={() => void download('csv')}
            isPending={busy === 'csv'}
          >
            <Download aria-hidden className="size-4" strokeWidth={2} />
            Download CSV
          </Button>
        </div>
        <div>
          <h3 className="text-[13px] font-semibold text-ink">Everything as JSON</h3>
          <p className="mt-1 text-[13px] text-ink-muted">
            A complete, versioned backup: accounts, transactions, categories, budgets, goals,
            recurring transactions, debts, assets, import profiles and preferences. Your password
            and sign-in details are never included.
          </p>
          <Button
            variant="secondary"
            className="mt-3"
            onPress={() => void download('json')}
            isPending={busy === 'json'}
          >
            <Download aria-hidden className="size-4" strokeWidth={2} />
            Download all my data
          </Button>
        </div>
      </div>
      {accounts.isError && (
        <Button size="sm" variant="ghost" onPress={() => void accounts.refetch()}>
          <RotateCw aria-hidden className="size-3.5" />
          Retry
        </Button>
      )}
    </section>
  );
}
