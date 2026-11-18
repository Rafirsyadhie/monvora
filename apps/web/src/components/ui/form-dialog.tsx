import { X } from 'lucide-react';
import { Button as AriaButton, Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { cn } from '@/lib/cn';

/**
 * A focused task in an overlay (create or edit something). Centered on wide
 * screens, a bottom sheet on phones. Escape and the close button cancel.
 */
export function FormDialog({
  isOpen,
  onOpenChange,
  title,
  description,
  isPending,
  wide,
  children,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: React.ReactNode;
  isPending?: boolean;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <ModalOverlay
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isDismissable={!isPending}
      isKeyboardDismissDisabled={isPending}
      className="fixed inset-0 z-50 flex items-end justify-center bg-scrim data-entering:animate-fade-in data-exiting:animate-fade-out sm:items-center sm:p-4"
    >
      <Modal
        className={cn(
          'max-h-[92dvh] w-full overflow-y-auto rounded-t-overlay border border-line bg-surface shadow-overlay outline-none data-exiting:animate-pop-out max-sm:data-entering:animate-slide-in-up sm:rounded-overlay sm:data-entering:animate-pop-in',
          wide ? 'sm:max-w-2xl' : 'sm:max-w-lg',
        )}
      >
        <Dialog className="relative p-5 outline-none sm:p-6">
          <div className="mb-5 pr-8">
            <Heading slot="title" className="display text-[21px] leading-tight text-ink">
              {title}
            </Heading>
            {description && <p className="mt-1 text-[13px] text-ink-muted">{description}</p>}
          </div>
          <AriaButton
            aria-label="Close"
            isDisabled={isPending}
            onPress={() => onOpenChange(false)}
            className="absolute right-4 top-4 rounded-control p-1.5 text-ink-muted outline-none data-hovered:bg-sunken data-hovered:text-ink data-focus-visible:outline-2 data-focus-visible:outline-brand"
          >
            <X aria-hidden className="size-4" strokeWidth={2} />
          </AriaButton>
          {children}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

/** Cancel / primary action row at the bottom of a dialog form. */
export function DialogActions({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-2 flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
      {children}
    </div>
  );
}
