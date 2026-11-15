import { useState } from 'react';
import { Plus, RotateCw, Trash2, Upload } from 'lucide-react';
import { decimalString } from '@monvora/shared';
import { Button } from '@/components/ui/button';
import { Checkbox, SegmentedControl, Switch } from '@/components/ui/choice';
import { ConfirmDialog } from '@/components/ui/dialog';
import { InlineAlert, Skeleton, Tag } from '@/components/ui/feedback';
import { AmountField, TextField } from '@/components/ui/field';
import { Select, SelectItem } from '@/components/ui/select';
import { BudgetMeter } from '@/components/money/budget-meter';
import { CashFlowSummary } from '@/components/money/cash-flow';
import { sampleAccounts } from './sample-data';

function Specimen({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <h3 className="mb-3 text-[13px] font-medium text-ink">{title}</h3>
      {children}
    </div>
  );
}

export function Controls() {
  const [amount, setAmount] = useState('1250000');
  const [txType, setTxType] = useState('expense');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  return (
    <div className="grid gap-10 lg:grid-cols-2">
      <Specimen title="Buttons">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary">
            <Plus aria-hidden className="size-4" strokeWidth={2} />
            New transaction
          </Button>
          <Button variant="secondary">Export CSV</Button>
          <Button variant="ghost">Cancel</Button>
          <Button variant="danger" onPress={() => setDeleteOpen(true)}>
            <Trash2 aria-hidden className="size-4" strokeWidth={2} />
            Delete
          </Button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button variant="primary" size="sm">
            Save
          </Button>
          <Button variant="secondary" size="sm">
            Edit
          </Button>
          <Button variant="primary" isDisabled>
            Disabled
          </Button>
          <Button variant="primary" isPending>
            Saving
          </Button>
        </div>
        <p className="mt-3 text-xs text-ink-muted">
          “Delete” opens the confirmation dialog; confirming shows the pending state.
        </p>
      </Specimen>

      <Specimen title="Choices">
        <SegmentedControl
          label="Transaction type"
          options={[
            { id: 'expense', label: 'Expense' },
            { id: 'income', label: 'Income' },
            { id: 'transfer', label: 'Transfer' },
          ]}
          value={txType}
          onChange={setTxType}
        />
        <div className="mt-3 flex flex-col">
          <Checkbox defaultSelected>Include in net worth</Checkbox>
          <Checkbox isIndeterminate>Select all transactions</Checkbox>
          <Switch defaultSelected>Warn me at 80% of a budget</Switch>
          <Switch isDisabled>Bank sync (not offered: Monvora never asks for bank logins)</Switch>
        </div>
      </Specimen>

      <Specimen title="Fields">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Description" placeholder="e.g. Hero Supermarket" />
          <AmountField
            label="Amount"
            currency="IDR"
            value={amount}
            onChange={setAmount}
            validate={(v) =>
              v === '' || decimalString.safeParse(v).success
                ? null
                : 'Use digits, with up to 4 decimals.'
            }
            validationBehavior="aria"
            description="Type 12,5 to see validation."
          />
          <Select label="Account" placeholder="Choose an account" defaultSelectedKey="BCA Debit">
            {sampleAccounts.map((a) => (
              <SelectItem key={a} id={a}>
                {a}
              </SelectItem>
            ))}
          </Select>
          <TextField
            label="Account name"
            defaultValue="BCA Debit"
            isInvalid
            errorMessage="You already have an account with this name."
          />
          <TextField label="Notes" description="Optional. Only you can see this." />
          <TextField label="Currency" defaultValue="IDR (account has transactions)" isDisabled />
        </div>
      </Specimen>

      <Specimen title="Feedback">
        <div className="flex flex-col gap-2">
          <InlineAlert tone="info" title="2 transactions in USD aren’t in these totals">
            No exchange rate is available for 9–10 Nov yet. Add a rate to include them.
          </InlineAlert>
          <InlineAlert tone="success" title="Imported 48 transactions">
            3 likely duplicates were skipped.
          </InlineAlert>
          <InlineAlert tone="warning" title="Subscriptions is at 88% with 16 days to go" />
          <InlineAlert
            tone="danger"
            title="Couldn’t save the transaction"
            action={
              <Button size="sm" variant="secondary">
                Retry
              </Button>
            }
          >
            Check your connection. Nothing was changed.
          </InlineAlert>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Tag>Archived</Tag>
          <Tag tone="brand">Recurring</Tag>
          <Tag tone="positive">Completed</Tag>
          <Tag tone="warning">Due in 3 days</Tag>
          <Tag tone="negative">Overdue</Tag>
        </div>
      </Specimen>

      <ConfirmDialog
        isOpen={deleteOpen}
        onOpenChange={(open) => {
          if (!deleting) setDeleteOpen(open);
        }}
        title="Delete this transaction?"
        confirmLabel="Delete transaction"
        isPending={deleting}
        onConfirm={() => {
          setDeleting(true);
          window.setTimeout(() => {
            setDeleting(false);
            setDeleteOpen(false);
          }, 1200);
        }}
      >
        “Hero Supermarket”, −Rp 182.000 on 14 Nov. Your BCA Debit balance will be updated. This
        can’t be undone.
      </ConfirmDialog>
    </div>
  );
}

export function DataDisplays() {
  return (
    <div className="grid gap-10 lg:grid-cols-2">
      <Specimen title="Budget pace: the four states">
        <div className="flex flex-col gap-5">
          <BudgetMeter
            name="Transport"
            spent="310000"
            limit="750000"
            remaining="440000"
            currency="IDR"
            elapsed={0.47}
            daysLeft={16}
            status="on_track"
          />
          <BudgetMeter
            name="Groceries"
            spent="1240000"
            limit="2000000"
            remaining="760000"
            currency="IDR"
            elapsed={0.47}
            daysLeft={16}
            status="spending_fast"
          />
          <BudgetMeter
            name="Subscriptions"
            spent="486000"
            limit="550000"
            remaining="64000"
            currency="IDR"
            elapsed={0.47}
            daysLeft={16}
            status="near_limit"
          />
          <BudgetMeter
            name="Eating out"
            spent="980000"
            limit="800000"
            remaining="-180000"
            currency="IDR"
            elapsed={0.47}
            daysLeft={16}
            status="over"
          />
        </div>
      </Specimen>
      <Specimen title="Cash flow: kept vs overspent">
        <div className="flex flex-col gap-8">
          <CashFlowSummary income="12450000" expenses="7832500" net="4617500" currency="IDR" />
          <CashFlowSummary income="6200000" expenses="7450000" net="-1250000" currency="IDR" />
        </div>
      </Specimen>
    </div>
  );
}

export function States() {
  return (
    <div className="grid gap-10 lg:grid-cols-3">
      <Specimen title="Loading">
        <div aria-busy="true" aria-label="Loading transactions">
          <div className="flex justify-between border-b border-line-strong pb-1.5">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-3 w-16" />
          </div>
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="flex items-center justify-between gap-4 border-b border-line py-3 last:border-b-0"
            >
              <div className="flex flex-col gap-1.5">
                <Skeleton className="h-3.5 w-36" />
                <Skeleton className="h-3 w-24" />
              </div>
              <Skeleton className="h-3.5 w-20" />
            </div>
          ))}
        </div>
      </Specimen>

      <Specimen title="Empty">
        <div className="border-y border-line py-8 text-center">
          <p className="font-medium text-ink">No transactions in November yet</p>
          <p className="mx-auto mt-1 max-w-64 text-[13px] text-ink-muted">
            Add one by hand or import a CSV from your bank’s statement.
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <Button variant="primary" size="sm">
              <Plus aria-hidden className="size-4" strokeWidth={2} />
              Add transaction
            </Button>
            <Button variant="secondary" size="sm">
              <Upload aria-hidden className="size-4" strokeWidth={2} />
              Import CSV
            </Button>
          </div>
        </div>
      </Specimen>

      <Specimen title="Error">
        <InlineAlert
          tone="danger"
          title="Couldn’t load transactions"
          action={
            <Button size="sm" variant="secondary">
              <RotateCw aria-hidden className="size-3.5" strokeWidth={2} />
              Retry
            </Button>
          }
        >
          The server didn’t respond. Your data is safe.
        </InlineAlert>
      </Specimen>
    </div>
  );
}
