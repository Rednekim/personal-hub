"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import type * as React from "react";
import { useRef } from "react";

import { isToastTarget, useReturnFocus } from "@/components/ui/overlay";
import { useCloseWatcher } from "@/lib/use-close-watcher";
import { cn } from "@/lib/utils";

export const Dialog = DialogPrimitive.Root;
export const DialogTitle = DialogPrimitive.Title;
export const DialogDescription = DialogPrimitive.Description;

type DialogContentProps = Omit<
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>,
  "onCloseAutoFocus" | "onInteractOutside"
>;

/** Centered accessible modal dialog styled with PersonalHub surface and border tokens. */
export function DialogContent(props: DialogContentProps) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-foreground/35 backdrop-blur-[2px] transition-opacity duration-150 dark:bg-black/65" />
      <DialogPanel {...props} />
    </DialogPrimitive.Portal>
  );
}

/** Mounted only while the dialog is open, so its state starts fresh each time. */
function DialogPanel({ className, children, ...props }: DialogContentProps) {
  const returnFocus = useReturnFocus();
  const closeRef = useRef<HTMLButtonElement>(null);
  // Clicking a `Dialog.Close` is how the content asks its root to close.
  useCloseWatcher(() => closeRef.current?.click());

  return (
    <DialogPrimitive.Content
      onCloseAutoFocus={returnFocus}
      onInteractOutside={(event) => {
        if (isToastTarget(event.target)) {
          event.preventDefault();
        }
      }}
      className={cn(
        "fixed left-1/2 top-1/2 z-50 flex max-h-[90vh] w-[calc(100vw-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-y-auto rounded-[var(--radius)] border border-border bg-card text-foreground shadow-xl outline-none",
        className,
      )}
      {...props}
    >
      {children}
      <DialogPrimitive.Close ref={closeRef} hidden />
    </DialogPrimitive.Content>
  );
}
