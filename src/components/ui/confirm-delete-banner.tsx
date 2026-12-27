"use client";

import { Button } from "@/components/ui/button";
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
}

/** Inline destructive confirmation banner with touch-sized cancel and confirm controls. */
export function ConfirmDeleteBanner({
  prompt,
  cancelLabel,
  confirmLabel,
  busy,
  onCancel,
  onConfirm,
  ariaLabel,
  className,
}: ConfirmDeleteBannerProps) {
  return (
    <div
      role="alertdialog"
      aria-label={ariaLabel ?? confirmLabel}
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius)] border border-destructive/40 bg-danger-soft px-3.5 py-2.5 text-[13px]",
        className,
      )}
    >
      <span className="min-w-0 flex-1 font-medium text-destructive">{prompt}</span>
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="sm" touch disabled={busy} onClick={onCancel}>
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
