import { Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { Button } from './button';

/**
 * Confirmation for destructive actions. Focus is trapped while open and
 * returns to the trigger on close; Escape cancels.
 */
export function ConfirmDialog({
  isOpen,
  onOpenChange,
  title,
  children,
  confirmLabel,
  onConfirm,
  isPending,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: React.ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  isPending?: boolean;
}) {
  return (
    <ModalOverlay
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isDismissable={!isPending}
      isKeyboardDismissDisabled={isPending}
      className="fixed inset-0 z-50 flex items-end justify-center bg-scrim p-4 data-entering:animate-fade-in data-exiting:animate-fade-out sm:items-center"
    >
      <Modal className="w-full max-w-md rounded-overlay border border-line bg-surface shadow-overlay outline-none data-entering:animate-pop-in data-exiting:animate-pop-out">
        <Dialog role="alertdialog" className="p-5 outline-none sm:p-6">
          <Heading slot="title" className="display text-[21px] leading-tight text-ink">
            {title}
          </Heading>
          <div className="mt-2 text-sm text-ink-muted">{children}</div>
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onPress={() => onOpenChange(false)} isDisabled={isPending}>
              Cancel
            </Button>
            <Button variant="danger" onPress={onConfirm} isPending={isPending}>
              {confirmLabel}
            </Button>
          </div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
