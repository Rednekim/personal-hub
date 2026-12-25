"use client";

import type * as React from "react";

import { cn } from "@/lib/utils";

export interface SegmentedOption<T extends string> {
  value: T;
  label: React.ReactNode;
  count?: number;
  icon?: React.ReactNode;
}

interface SegmentedControlProps<T extends string> {
  ariaLabel: string;
  value: T;
  options: ReadonlyArray<SegmentedOption<T>>;
  onChange: (value: T) => void;
  size?: "compact" | "default" | "responsive";
  fullWidth?: boolean;
  disabled?: boolean;
  uppercase?: boolean;
  className?: string;
}

const BUTTON_SIZE_CLASSES = {
  compact: "h-7 px-2.5 text-[13px]",
  default: "h-8 px-3.5 text-[13px]",
  responsive: "min-h-11 px-3.5 text-[13px] md:min-h-8 md:px-3",
} as const;

/** Shared pill segmented control for theme, locale, currency, and workspace filter toggles. */
export function SegmentedControl<T extends string>({
  ariaLabel,
  value,
  options,
  onChange,
  size = "default",
  fullWidth = false,
  disabled = false,
  uppercase = false,
  className,
}: SegmentedControlProps<T>) {
  return (
    <fieldset
      aria-label={ariaLabel}
      className={cn(
        "min-w-0 max-w-full overflow-x-auto rounded-full border border-border bg-muted p-0.5 transition-opacity duration-150",
        fullWidth ? "grid w-full grid-flow-col auto-cols-fr" : "inline-flex",
        disabled && "opacity-70",
        className,
      )}
    >
      {options.map((option) => {
        const active = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            disabled={disabled}
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              BUTTON_SIZE_CLASSES[size],
              uppercase && "uppercase",
              active
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option.icon}
            <span>{option.label}</span>
            {typeof option.count === "number" ? (
              <span className="tabular-nums text-[11.5px] opacity-75 sm:text-[12px]">
                {option.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </fieldset>
  );
}
