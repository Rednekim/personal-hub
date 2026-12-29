"use client";

import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from "lucide-react";
import type * as React from "react";
import { type ChevronProps, DayPicker } from "react-day-picker";
import { enGB, it } from "react-day-picker/locale";

import type { AppLocale } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";

export type CalendarProps = React.ComponentProps<typeof DayPicker> & {
  /** App language. The matching date locale stays in this lazy chunk. */
  language: AppLocale;
};

function CalendarChevron({ orientation, className }: ChevronProps) {
  if (orientation === "left") {
    return <ChevronLeft className={cn("h-4 w-4", className)} aria-hidden="true" />;
  }
  if (orientation === "right") {
    return <ChevronRight className={cn("h-4 w-4", className)} aria-hidden="true" />;
  }
  if (orientation === "up") {
    return <ChevronUp className={cn("h-3.5 w-3.5", className)} aria-hidden="true" />;
  }
  return <ChevronDown className={cn("h-3.5 w-3.5", className)} aria-hidden="true" />;
}

const navButtonClass =
  "pointer-events-auto inline-flex h-8 w-8 items-center justify-center rounded-full border border-input bg-background text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:pointer-events-none aria-disabled:opacity-40";

/** Accessible calendar grid built on react-day-picker v10 styled with PersonalHub tokens. */
export function Calendar({
  className,
  classNames,
  components,
  showOutsideDays = true,
  language,
  ...props
}: CalendarProps) {
  return (
    <DayPicker
      locale={language === "it" ? it : enGB}
      showOutsideDays={showOutsideDays}
      className={cn("w-fit select-none p-3", className)}
      classNames={{
        root: "w-fit",
        months: "relative flex flex-col gap-3",
        month: "flex w-full flex-col gap-3",
        month_caption: "relative flex h-9 items-center justify-center px-9",
        caption_label: "inline-flex items-center gap-1 text-[14px] font-medium text-foreground",
        dropdowns: "flex items-center justify-center gap-1.5",
        dropdown_root:
          "relative inline-flex items-center rounded-[var(--radius-sm)] border border-input bg-background px-2 py-1 text-[13px] font-medium text-foreground transition-colors hover:bg-accent focus-within:ring-2 focus-within:ring-ring",
        dropdown: "absolute inset-0 cursor-pointer bg-popover text-popover-foreground opacity-0",
        nav: "pointer-events-none absolute inset-x-0 top-0 z-10 flex h-9 items-center justify-between",
        button_previous: navButtonClass,
        button_next: navButtonClass,
        month_grid: "w-full border-collapse",
        weekdays: "flex",
        weekday: "w-10 text-center text-[12px] font-medium text-muted-foreground sm:w-9",
        week: "mt-1 flex w-full",
        day: "relative p-0 text-center text-[13px] tabular-nums",
        day_button:
          "inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-sm)] text-[13px] font-normal text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40 sm:h-9 sm:w-9",
        today:
          "[&:not([aria-selected=true])>button]:bg-secondary [&:not([aria-selected=true])>button]:font-semibold [&:not([aria-selected=true])>button]:text-secondary-foreground",
        selected:
          "[&>button]:bg-primary [&>button]:font-semibold [&>button]:text-primary-foreground [&>button]:hover:bg-primary [&>button]:hover:text-primary-foreground",
        outside: "[&>button]:text-muted-foreground/55",
        disabled: "[&>button]:text-muted-foreground/40 [&>button]:opacity-50",
        hidden: "invisible",
        ...classNames,
      }}
      components={{
        Chevron: CalendarChevron,
        ...components,
      }}
      {...props}
    />
  );
}
