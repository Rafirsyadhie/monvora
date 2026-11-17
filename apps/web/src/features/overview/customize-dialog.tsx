import { useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { DASHBOARD_WIDGET_INFO, type DashboardLayout, type DashboardWidget } from '@monvora/shared';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/choice';
import { InlineAlert, Tag } from '@/components/ui/feedback';
import { DialogActions, FormDialog } from '@/components/ui/form-dialog';
import { useToast } from '@/components/ui/toast';
import { useUpdateMe } from '../me/api';

/**
 * Show, hide and reorder the Overview's sections with buttons (no dragging),
 * so it works the same with a mouse, a keyboard, a screen reader or a thumb.
 */
export function CustomizeDialog({
  layout,
  isOpen,
  onOpenChange,
}: {
  layout: DashboardLayout;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const update = useUpdateMe();
  return (
    <FormDialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title="Customize your overview"
      description="Choose which sections show, and in what order. On larger screens, wide sections sit on the left and narrow ones on the right."
      isPending={update.isPending}
    >
      <CustomizeForm
        key={String(isOpen)}
        layout={layout}
        update={update}
        onDone={() => onOpenChange(false)}
      />
    </FormDialog>
  );
}

function CustomizeForm({
  layout,
  update,
  onDone,
}: {
  layout: DashboardLayout;
  update: ReturnType<typeof useUpdateMe>;
  onDone: () => void;
}) {
  const toast = useToast();
  const [order, setOrder] = useState<DashboardWidget[]>(layout.order);
  const [hidden, setHidden] = useState<Set<DashboardWidget>>(new Set(layout.hidden));
  const [failure, setFailure] = useState<string | null>(null);

  const move = (index: number, by: -1 | 1) =>
    setOrder((o) => {
      const next = [...o];
      [next[index], next[index + by]] = [next[index + by]!, next[index]!];
      return next;
    });

  async function save(dashboard: DashboardLayout | null, message: string) {
    setFailure(null);
    try {
      await update.mutateAsync({ dashboard });
      toast({ message });
      onDone();
    } catch (error) {
      setFailure((error as Error).message);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="border-t border-line" aria-label="Sections">
        {order.map((w, i) => {
          const info = DASHBOARD_WIDGET_INFO[w];
          return (
            <li key={w} className="flex items-center gap-2 border-b border-line py-2">
              <Checkbox
                isSelected={!hidden.has(w)}
                onChange={(show) =>
                  setHidden((h) => {
                    const next = new Set(h);
                    if (show) next.delete(w);
                    else next.add(w);
                    return next;
                  })
                }
                className="min-w-0 flex-1"
              >
                <span className="min-w-0">
                  <span className="block text-ink">{info.label}</span>
                  <span className="block truncate text-xs text-ink-muted">{info.description}</span>
                </span>
              </Checkbox>
              <Tag className="max-sm:hidden">
                {info.column === 'top' ? 'Full width' : info.column === 'main' ? 'Wide' : 'Narrow'}
              </Tag>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Move ${info.label} up`}
                isDisabled={i === 0}
                onPress={() => move(i, -1)}
              >
                <ArrowUp aria-hidden className="size-4" strokeWidth={2} />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Move ${info.label} down`}
                isDisabled={i === order.length - 1}
                onPress={() => move(i, 1)}
              >
                <ArrowDown aria-hidden className="size-4" strokeWidth={2} />
              </Button>
            </li>
          );
        })}
      </ul>
      {hidden.size === order.length && (
        <p className="text-xs text-ink-muted">
          Every section is hidden; the Overview will only show alerts.
        </p>
      )}
      {failure && (
        <InlineAlert tone="danger" title="Couldn’t save the layout">
          {failure}
        </InlineAlert>
      )}
      <DialogActions>
        <Button
          variant="ghost"
          className="mr-auto"
          onPress={() => void save(null, 'Overview reset to the default layout.')}
          isDisabled={update.isPending}
        >
          Reset to default
        </Button>
        <Button variant="secondary" onPress={onDone} isDisabled={update.isPending}>
          Cancel
        </Button>
        <Button
          variant="primary"
          isPending={update.isPending}
          onPress={() =>
            void save({ order, hidden: order.filter((w) => hidden.has(w)) }, 'Overview updated.')
          }
        >
          Save layout
        </Button>
      </DialogActions>
    </div>
  );
}
