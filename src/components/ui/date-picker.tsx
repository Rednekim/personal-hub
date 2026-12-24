"use client";

import type { VariantProps } from "class-variance-authority";
import { Calendar as CalendarIcon } from "lucide-react";
import { useId, useState } from "react";
import { enGB, it } from "react-day-picker/locale";

import { Calendar } from "@/components/ui/calendar";
import { inputVariants } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { parseLocalIsoDate, toLocalIsoDate } from "@/lib/date";
import { formatIsoDate } from "@/lib/format";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

export interface DatePickerPreset {
  label: string;
  value: string;
}

export interface DatePickerProps extends VariantProps<typeof inputVariants> {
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
}: DatePickerProps) {
  const { locale, t } = useLocale();
  const valueId = useId();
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

  const dayPickerLocale = locale === "it" ? it : enGB;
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
    <Popover open={open} onOpenChange={handleOpenChange} modal={modal}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          disabled={disabled}
          aria-label={ariaLabel ? `${ariaLabel}: ${formattedLabel}` : undefined}
          aria-describedby={ariaLabel ? undefined : valueId}
          className={cn(
            inputVariants({ shape, controlSize }),
            "tabular-nums inline-flex items-center justify-between gap-2 text-left font-normal",
            !selectedDate && "text-muted-foreground",
            className,
          )}
        >
          <span id={valueId} suppressHydrationWarning className="truncate">
            {formattedLabel}
          </span>
          <CalendarIcon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>
      </PopoverTrigger>

      {name ? <input type="hidden" name={name} value={value} /> : null}

      <PopoverContent
        align={align}
        aria-label={ariaLabel ?? t.datePicker.placeholder}
        onEscapeKeyDown={(event) => {
          event.stopPropagation();
        }}
      >
        {presets && presets.length > 0 ? (
          <div className="flex w-0 min-w-full flex-wrap gap-1.5 border-b border-border p-2.5">
            {presets.map((preset) => {
              const active = preset.value === value;
              return (
                <button
                  key={`${preset.label}-${preset.value}`}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handlePresetClick(preset.value)}
                  className={cn(
                    "min-h-[30px] rounded-full border px-2.5 text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground",
                  )}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        ) : null}

        <Calendar
          mode="single"
          locale={dayPickerLocale}
          captionLayout="dropdown"
          startMonth={yearBounds.startMonth}
          endMonth={yearBounds.endMonth}
          month={displayMonth}
          onMonthChange={setDisplayMonth}
          selected={selectedDate}
          onSelect={handleSelect}
        />
      </PopoverContent>
    </Popover>
  );
}
