"use client";

import type * as React from "react";
import { useRef } from "react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export interface UnderlineTabItem<T extends string> {
  id: T;
  label: string;
  badge?: number;
}

export interface UnderlineTabsProps<T extends string> {
  idPrefix: string;
  ariaLabel: string;
  activeTab: T;
  items: ReadonlyArray<UnderlineTabItem<T>>;
  onSelect: (tab: T) => void;
  className?: string;
}

/** Accessible underline tab list with roving tabIndex and Arrow/Home/End keyboard navigation. */
export function UnderlineTabs<T extends string>({
  idPrefix,
  ariaLabel,
  activeTab,
  items,
  onSelect,
  className,
}: UnderlineTabsProps<T>) {
  const tabRefs = useRef<Partial<Record<T, HTMLButtonElement | null>>>({});

  function handleKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % items.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + items.length) % items.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = items.length - 1;
    }

    if (nextIndex !== null) {
      const targetTab = items[nextIndex];
      if (!targetTab) {
        return;
      }
      event.preventDefault();
      onSelect(targetTab.id);
      tabRefs.current[targetTab.id]?.focus();
    }
  }

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn("flex gap-6 overflow-x-auto border-b border-border", className)}
    >
      {items.map((tab, index) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              tabRefs.current[tab.id] = el;
            }}
            id={`${idPrefix}-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-controls={`${idPrefix}-panel-${tab.id}`}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onSelect(tab.id)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={cn(
              "relative inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap border-b-2 pb-2.5 pt-1 text-[14.5px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              isActive
                ? "border-foreground font-semibold text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            <span>{tab.label}</span>
            {tab.badge !== undefined ? (
              <Badge variant="muted" size="sm">
                {tab.badge}
              </Badge>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
