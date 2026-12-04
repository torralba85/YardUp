"use client";

import { useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { Drawer } from "vaul";

/** Props for {@link FineTuneDrawer}. */
export interface FineTuneDrawerProps {
  /** Whether the drawer is open. */
  open: boolean;
  /** Called when the drawer is dismissed (swipe, scrim tap, or close button). */
  onClose: () => void;
  /** The advanced controls — typically the full FeasibilityInspector. */
  children: ReactNode;
}

/**
 * Optional progressive-disclosure drawer for the mobile journey's advanced
 * controls (dimensions, roof, finish, assumptions). Launched from Shape or
 * Check; never part of the default path.
 */
export default function FineTuneDrawer({ open, onClose, children }: FineTuneDrawerProps) {
  const returnFocus=useRef<HTMLElement|null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  return (
    <Drawer.Root open={open} onOpenChange={(next) => !next && onClose()}>
      {/* Closing must release the modal and focus even if an exit animation stalls. */}
      {open && <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-(--z-index-sheet) bg-lot-scrim" />
        <Drawer.Content
          data-testid="fine-tune-drawer"
          onCloseAutoFocus={event=>{event.preventDefault();returnFocus.current?.focus();}}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            closeRef.current?.focus();
          }}
          aria-label="Fine-tune your ADU"
          className="fixed bottom-0 left-0 right-0 z-(--z-index-sheet) flex h-[92dvh] flex-col border-t-[1.5px] border-lot-ink bg-lot-chalk shadow-card outline-none"
        >
          <div className="relative flex shrink-0 items-center justify-between border-b border-lot-line px-4 pb-2.5 pt-4">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-2 h-1 w-10 -translate-x-1/2 rounded-full bg-lot-stone"
            />
            <div className="min-w-0 pr-2">
              <Drawer.Title className="font-display text-lg font-medium tracking-[-0.02em] text-lot-ink">
                Fine-tune your ADU
              </Drawer.Title>
              <Drawer.Description className="sr-only">
                Adjust exact dimensions, roof, finish, and financial assumptions.
              </Drawer.Description>
            </div>
            <button
              type="button"
              ref={closeRef}
              aria-label="Close fine-tune panel"
              onClick={onClose}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control border border-lot-line text-lot-stone motion-safe:transition-colors hover:border-lot-ink hover:bg-lot-surface hover:text-lot-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lot-orange-ink focus-visible:ring-offset-2 focus-visible:ring-offset-lot-chalk"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <div
            className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-4"
            style={{ paddingBottom: "calc(2rem + env(safe-area-inset-bottom, 0px))" }}
          >
            {children}
          </div>
        </Drawer.Content>
      </Drawer.Portal>}
    </Drawer.Root>
  );
}
