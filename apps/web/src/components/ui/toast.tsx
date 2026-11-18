import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { Button as AriaButton } from 'react-aria-components';
import { cn } from '@/lib/cn';

interface ToastInput {
  tone?: 'success' | 'danger';
  message: string;
  action?: { label: string; onAction: () => void };
}
interface Toast extends ToastInput {
  id: number;
}

const ToastContext = createContext<((toast: ToastInput) => void) | null>(null);

/** Brief confirmations ("Account archived") with an optional action such as Undo. */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback(
    (id: number) => setToasts((all) => all.filter((t) => t.id !== id)),
    [],
  );
  const push = useCallback(
    (toast: ToastInput) => {
      const id = nextId.current++;
      setToasts((all) => [...all.slice(-2), { ...toast, id }]);
      window.setTimeout(() => dismiss(id), toast.action ? 7000 : 4000);
    },
    [dismiss],
  );
  const value = useMemo(() => push, [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        role="region"
        aria-label="Notifications"
        className="pointer-events-none fixed inset-x-4 bottom-4 z-[60] flex flex-col items-center gap-2 max-lg:bottom-[5.25rem] sm:inset-x-auto sm:right-6 sm:items-end"
      >
        {toasts.map((t) => {
          const Icon = t.tone === 'danger' ? CircleAlert : CircleCheck;
          return (
            <div
              key={t.id}
              role={t.tone === 'danger' ? 'alert' : 'status'}
              className="pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-overlay border border-line bg-surface px-3.5 py-3 text-sm text-ink shadow-overlay animate-slide-in-up sm:w-auto sm:min-w-72"
            >
              <Icon
                aria-hidden
                className={cn(
                  'size-4 shrink-0',
                  t.tone === 'danger' ? 'text-negative' : 'text-positive',
                )}
                strokeWidth={2}
              />
              <span className="flex-1">{t.message}</span>
              {t.action && (
                <AriaButton
                  onPress={() => {
                    t.action?.onAction();
                    dismiss(t.id);
                  }}
                  className="rounded-control px-2 py-1 text-[13px] font-medium text-brand outline-none data-hovered:bg-brand-soft data-focus-visible:outline-2 data-focus-visible:outline-brand"
                >
                  {t.action.label}
                </AriaButton>
              )}
              <AriaButton
                aria-label="Dismiss"
                onPress={() => dismiss(t.id)}
                className="rounded-control p-1 text-ink-muted outline-none data-hovered:bg-sunken data-focus-visible:outline-2 data-focus-visible:outline-brand"
              >
                <X aria-hidden className="size-3.5" strokeWidth={2} />
              </AriaButton>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const push = useContext(ToastContext);
  if (!push) throw new Error('useToast must be used inside <ToastProvider>');
  return push;
}
