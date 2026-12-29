"use client";

import type { VariantProps } from "class-variance-authority";
import { Calendar as CalendarIcon } from "lucide-react";
import dynamic from "next/dynamic";
import type * as React from "react";
import { useState } from "react";

import type { inputVariants } from "@/components/ui/input";
import { PickerField } from "@/components/ui/picker-field";
import { Skeleton } from "@/components/ui/skeleton";
import { parseLocalIsoDate, toLocalIsoDate } from "@/lib/date";
import { formatIsoDate } from "@/lib/format";
import { useLocale } from "@/lib/i18n/context";

// react-day-picker and date-fns load when the popover first opens. The placeholder matches the
// size of a five-week month, so the popover keeps its width and barely moves when it arrives.
const Calendar = dynamic(() => import("@/components/ui/calendar").then((mod) => mod.Calendar), {
  ssr: false,
  loading: () => <Skeleton className="m-3 h-[286px] w-[280px] sm:h-[266px] sm:w-[252px]" />,
});

export interface DatePickerPreset {
  label: string;
  value: string;
}

export interface DatePickerProps
  extends VariantProps<typeof inputVariants>, Pick<React.AriaAttributes, "aria-describedby"> {
  id?: string;
  name?: string;
  value: string;
  onChange: (nextIsoDate: string) => void;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  presets?: readonly DatePickerPreset[];
  modal?: boolean;
  align?: "start" | "center" | "end";
  className?: string;
}

/** Shared controlled YYYY-MM-DD date picker backed by Radix Popover and react-day-picker. */
export function DatePicker({
  id,
  name,
  value,
  onChange,
  shape,
  controlSize,
  required = true,
  disabled = false,
  placeholder,
  ariaLabel,
  presets,
  modal = false,
  align = "start",
  className,
  "aria-describedby": describedBy,
}: DatePickerProps) {
  const { locale, t } = useLocale();
  const [open, setOpen] = useState(false);

  const selectedDate = parseLocalIsoDate(value);
  const [displayMonth, setDisplayMonth] = useState<Date>(() => selectedDate ?? new Date());
  const [yearBounds] = useState(() => {
    const year = new Date().getFullYear();
    return {
      startMonth: new Date(year - 10, 0, 1),
      endMonth: new Date(year + 15, 11, 1),
    };
  });

  const formattedLabel = selectedDate
    ? formatIsoDate(value, locale)
    : (placeholder ?? t.datePicker.placeholder);

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setDisplayMonth(selectedDate ?? new Date());
    }
    setOpen(nextOpen);
  }

  function handleSelect(nextDate: Date | undefined) {
    if (!nextDate) {
      if (!required) {
        onChange("");
      }
      setOpen(false);
      return;
    }
    onChange(toLocalIsoDate(nextDate));
    setOpen(false);
  }

  function handlePresetClick(presetValue: string) {
    onChange(presetValue);
    setOpen(false);
  }

  return (
    <PickerField
      open={open}
      onOpenChange={handleOpenChange}
      modal={modal}
      align={align}
      id={id}
      name={name}
      value={value}
      disabled={disabled}
      hasValue={Boolean(selectedDate)}
      displayLabel={formattedLabel}
      suppressHydrationWarning
      ariaLabel={ariaLabel}
      aria-describedby={describedBy}
      popoverAriaLabel={ariaLabel ?? t.datePicker.placeholder}
      shape={shape}
      controlSize={controlSize}
      icon={<CalendarIcon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
      presets={presets}
      presetsLayout="wrap"
      onSelectPreset={handlePresetClick}
      className={className}
    >
      <Calendar
        mode="single"
        language={locale}
        captionLayout="dropdown"
        startMonth={yearBounds.startMonth}
        endMonth={yearBounds.endMonth}
        month={displayMonth}
        onMonthChange={setDisplayMonth}
        selected={selectedDate}
        onSelect={handleSelect}
      />
    </PickerField>
  );
}
