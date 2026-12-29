"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ArrowLeft, X } from "lucide-react";
import type * as React from "react";
import { createContext, useContext, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { ConfirmDeleteBanner } from "@/components/ui/confirm-delete-banner";
import { isToastTarget, useReturnFocus } from "@/components/ui/overlay";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocale } from "@/lib/i18n/context";
import { useCloseWatcher } from "@/lib/use-close-watcher";
import { cn } from "@/lib/utils";

export const Sheet = DialogPrimitive.Root;
export const SheetTitle = DialogPrimitive.Title;
export const SheetDescription = DialogPrimitive.Description;

type SheetContentProps = Omit<
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>,
  "onCloseAutoFocus" | "onEscapeKeyDown" | "onInteractOutside"
>;

interface SheetGuard {
  setDirty: (isDirty: boolean) => void;
  /** Runs `action`, after asking first when there is unsaved input. */
  requestClose: (action: () => void) => void;
}

const SheetGuardContext = createContext<SheetGuard>({
  setDirty: () => {},
  requestClose: (action) => action(),
});

/**
 * For a form inside a sheet. While `isDirty`, Esc, a click outside and the header buttons ask
 * before closing. Send the form's own Cancel button through the returned function.
 */
export function useSheetGuard(isDirty: boolean): SheetGuard["requestClose"] {
  const { setDirty, requestClose } = useContext(SheetGuardContext);

  useEffect(() => {
    setDirty(isDirty);
    return () => setDirty(false);
  }, [setDirty, isDirty]);

  return requestClose;
}

/** Accessible slide-over drawer (right pane on desktop, full-height sheet on mobile). */
export function SheetContent(props: SheetContentProps) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-foreground/30 backdrop-blur-[1px] transition-opacity duration-150 dark:bg-black/60" />
      <SheetPanel {...props} />
    </DialogPrimitive.Portal>
  );
}

/** Mounted only while the sheet is open, so its state starts fresh each time. */
function SheetPanel({ className, children, ...props }: SheetContentProps) {
  const { t } = useLocale();
  const returnFocus = useReturnFocus();
  const isDirtyRef = useRef(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  /** The close that waits for an answer to "Discard changes?". */
  const [pendingClose, setPendingClose] = useState<(() => void) | null>(null);

  const [guard] = useState<SheetGuard>(() => ({
    setDirty(isDirty) {
      isDirtyRef.current = isDirty;
      if (!isDirty) {
        setPendingClose(null);
      }
    },
    requestClose(action) {
      if (isDirtyRef.current) {
        setPendingClose(() => action);
      } else {
        action();
      }
    },
  }));

  // Clicking a `Dialog.Close` is how the content asks its root to close.
  const close = () => closeRef.current?.click();

  useCloseWatcher(close, (event) => {
    if (isDirtyRef.current) {
      event.preventDefault();
      guard.requestClose(close);
    }
  });

  return (
    <DialogPrimitive.Content
      data-sheet-content=""
      onCloseAutoFocus={returnFocus}
      onEscapeKeyDown={(event) => {
        if (isDirtyRef.current) {
          event.preventDefault();
          guard.requestClose(close);
        }
      }}
      onInteractOutside={(event) => {
        if (isToastTarget(event.target)) {
          event.preventDefault();
        } else if (isDirtyRef.current && !event.defaultPrevented) {
          event.preventDefault();
          // Keeps the press from moving focus off the question.
          event.detail.originalEvent.preventDefault();
          guard.requestClose(close);
        }
      }}
      className={cn(
        "fixed inset-y-0 right-0 z-50 flex w-full flex-col bg-card text-foreground shadow-xl outline-none sm:max-w-[500px] sm:border-l sm:border-border",
        className,
      )}
      {...props}
    >
      <SheetGuardContext.Provider value={guard}>{children}</SheetGuardContext.Provider>
      <DialogPrimitive.Close ref={closeRef} hidden />
      {pendingClose ? (
        <div className="absolute inset-x-0 bottom-0 border-t border-border bg-card p-4">
          <ConfirmDeleteBanner
            prompt={t.discard.prompt}
            cancelLabel={t.discard.keep}
            confirmLabel={t.discard.confirm}
            ariaLabel={t.discard.prompt}
            busy={false}
            onCancel={() => setPendingClose(null)}
            onConfirm={() => {
              isDirtyRef.current = false;
              setPendingClose(null);
              pendingClose();
            }}
          />
        </div>
      ) : null}
    </DialogPrimitive.Content>
  );
}

export interface SheetHeaderProps {
  title: string;
  description?: string;
  descriptionSrOnly?: boolean;
  backLabel: string;
  closeLabel: string;
  onClose: () => void;
  /** Focuses the title when the sheet opens, and again whenever this value changes. */
  titleFocusKey?: string;
}

/** Shared slide-over header bar with 44px mobile back button, title, description, and desktop close button. */
export function SheetHeader({
  title,
  description,
  descriptionSrOnly = false,
  backLabel,
  closeLabel,
  onClose,
  titleFocusKey,
}: SheetHeaderProps) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const { requestClose } = useContext(SheetGuardContext);

  useEffect(() => {
    if (titleFocusKey) {
      titleRef.current?.focus();
    }
  }, [titleFocusKey]);

  return (
    <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-6">
      <button
        type="button"
        onClick={() => requestClose(onClose)}
        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-[14px] font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:hidden"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>{backLabel}</span>
      </button>

      <div className="min-w-0 flex-1 text-center sm:text-left">
        <SheetTitle
          ref={titleRef}
          tabIndex={-1}
          className="truncate font-display text-base font-semibold tracking-[-0.02em] outline-none sm:text-lg"
        >
          {title}
        </SheetTitle>
        {description ? (
          <SheetDescription
            className={
              descriptionSrOnly
                ? "sr-only"
                : "sr-only sm:not-sr-only sm:text-[13px] sm:text-muted-foreground"
            }
          >
            {description}
          </SheetDescription>
        ) : null}
      </div>

      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={closeLabel}
        onClick={() => requestClose(onClose)}
        className="hidden shrink-0 sm:inline-flex"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  );
}

/** Compact loading skeleton displayed inside a Sheet while a lazy-loaded body chunk resolves. */
export function SheetBodySkeleton() {
  return (
    <div className="flex flex-1 flex-col gap-4 p-5 sm:p-6" aria-busy="true">
      <Skeleton className="h-10 w-full" />
      <div className="grid grid-cols-2 gap-3">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-10 w-2/3" />
    </div>
  );
}
