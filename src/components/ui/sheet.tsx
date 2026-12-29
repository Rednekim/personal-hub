"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ArrowLeft, X } from "lucide-react";
import type * as React from "react";
import { useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import { isToastTarget, useReturnFocus } from "@/components/ui/overlay";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export const Sheet = DialogPrimitive.Root;
export const SheetTitle = DialogPrimitive.Title;
export const SheetDescription = DialogPrimitive.Description;

type SheetContentProps = Omit<
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>,
  "onCloseAutoFocus" | "onInteractOutside"
>;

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
function SheetPanel({ className, ...props }: SheetContentProps) {
  const returnFocus = useReturnFocus();

  return (
    <DialogPrimitive.Content
      data-sheet-content=""
      onCloseAutoFocus={returnFocus}
      onInteractOutside={(event) => {
        if (isToastTarget(event.target)) {
          event.preventDefault();
        }
      }}
      className={cn(
        "fixed inset-y-0 right-0 z-50 flex w-full flex-col bg-card text-foreground shadow-xl outline-none sm:max-w-[500px] sm:border-l sm:border-border",
        className,
      )}
      {...props}
    />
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

  useEffect(() => {
    if (titleFocusKey) {
      titleRef.current?.focus();
    }
  }, [titleFocusKey]);

  return (
    <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-6">
      <button
        type="button"
        onClick={onClose}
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
        onClick={onClose}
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
