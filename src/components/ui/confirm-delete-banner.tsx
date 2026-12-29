"use client";

import type * as React from "react";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { useCloseWatcher } from "@/lib/use-close-watcher";
import { cn } from "@/lib/utils";

export interface ConfirmDeleteBannerProps {
  prompt: string;
  cancelLabel: string;
  confirmLabel: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  ariaLabel?: string;
  className?: string;
  /** Where focus goes when the banner closes, if not to the control that opened it. */
  returnFocusRef?: React.RefObject<HTMLElement | null>;
}

/**
 * Inline destructive confirmation banner with touch-sized cancel and confirm controls. It takes
 * focus when it appears, and Esc or Back answers it instead of closing the sheet or dialog around it.
 */
export function ConfirmDeleteBanner({
  prompt,
  cancelLabel,
  confirmLabel,
  busy,
  onCancel,
  onConfirm,
  ariaLabel,
  className,
  returnFocusRef,
}: ConfirmDeleteBannerProps) {
  const bannerRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [opener] = useState(() => document.activeElement);

  const handleEscape = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape") {
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    const layer = target?.closest('[role="dialog"]');
    // An open popover handles its own Esc, and so does a sheet or dialog opened over the banner.
    const elsewhere =
      target?.closest("[data-radix-popper-content-wrapper]") ||
      (layer && !layer.contains(bannerRef.current));
    if (elsewhere) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (!busy) {
      onCancel();
    }
  });

  // Back answers the question, as Esc does.
  useCloseWatcher(() => {
    if (!busy) {
      onCancel();
    }
  });

  // Read when the banner closes: by then the control it replaced is back, as a new element.
  const readReturnTarget = useEffectEvent(() => returnFocusRef?.current);

  useEffect(() => {
    const dialog = bannerRef.current?.closest<HTMLElement>('[role="dialog"]');
    // Waits a frame, so a menu that is closing cannot take the focus back.
    const frame = requestAnimationFrame(() => cancelRef.current?.focus());
    const onKeyDown = (event: KeyboardEvent) => handleEscape(event);
    // Radix listens on `document` in the capture phase, so only `window` runs before it.
    window.addEventListener("keydown", onKeyDown, true);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKeyDown, true);
      // Move focus only if closing the banner left it nowhere.
      const active = document.activeElement;
      if (active && active !== document.body && active !== dialog) {
        return;
      }
      const target = [readReturnTarget(), opener].find(
        (element) =>
          element instanceof HTMLElement && element !== document.body && element.isConnected,
      );
      ((target as HTMLElement | undefined) ?? dialog)?.focus();
    };
  }, [opener]);

  return (
    <div
      ref={bannerRef}
      role="alertdialog"
      aria-label={ariaLabel ?? confirmLabel}
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius)] border border-destructive/40 bg-danger-soft px-3.5 py-2.5 text-[13px]",
        className,
      )}
    >
      <span className="min-w-0 flex-1 font-medium text-destructive">{prompt}</span>
      <div className="flex items-center gap-2">
        <Button
          ref={cancelRef}
          type="button"
          variant="outline"
          size="sm"
          touch
          disabled={busy}
          onClick={onCancel}
        >
          {cancelLabel}
        </Button>
        <Button
          type="button"
          variant="destructive"
          size="sm"
          touch
          disabled={busy}
          onClick={onConfirm}
        >
          {confirmLabel}
        </Button>
      </div>
    </div>
  );
}
