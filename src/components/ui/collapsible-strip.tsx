"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import type * as React from "react";

import { cardSurfaceClass } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface CollapsibleStripProps {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  summary: React.ReactNode;
  toggleLabel: string;
  ariaLabel?: string;
  containerRef?: React.RefObject<HTMLDivElement | null>;
  children: React.ReactNode;
}

/** Single-line collapsible card strip with a 44px touch toggle that mounts its body only when open. */
export function CollapsibleStrip({
  open,
  onOpenChange,
  summary,
  toggleLabel,
  ariaLabel,
  containerRef,
  children,
}: CollapsibleStripProps) {
  return (
    <div ref={containerRef} className={cn(cardSurfaceClass, "overflow-hidden")}>
      <button
        type="button"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => onOpenChange(!open)}
        className="flex min-h-11 w-full flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-left text-[13px] text-muted-foreground transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="tabular-nums min-w-0 truncate">{summary}</span>
        <span className="inline-flex shrink-0 items-center gap-1 font-medium text-foreground">
          <span>{toggleLabel}</span>
          {open ? (
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          )}
        </span>
      </button>

      {open ? children : null}
    </div>
  );
}
