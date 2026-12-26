"use client";

import type { VariantProps } from "class-variance-authority";
import { Clock } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { inputVariants } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatTimeParts, getMinuteOptions, parseTimeParts } from "@/lib/date";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

const HOURS_24 = Array.from({ length: 24 }, (_, hour) => hour);

export interface TimePickerProps extends VariantProps<typeof inputVariants> {
  id?: string;
  name?: string;
  value: string;
  onChange: (nextTime: string) => void;
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  presets?: readonly string[];
  minuteStep?: number;
  modal?: boolean;
  align?: "start" | "center" | "end";
  className?: string;
}

/** Shared controlled 24-hour HH:MM time picker backed by Radix Popover. */
export function TimePicker({
  id,
  name,
  value,
  onChange,
  shape,
  controlSize,
  disabled = false,
  placeholder,
  ariaLabel,
  presets,
  minuteStep = 5,
  modal = false,
  align = "start",
  className,
}: TimePickerProps) {
  const { t } = useLocale();
  const valueId = useId();
  const [open, setOpen] = useState(false);
  const hoursListRef = useRef<HTMLDivElement | null>(null);
  const minutesListRef = useRef<HTMLDivElement | null>(null);

  const parsed = parseTimeParts(value);
  const selectedHour = parsed?.hours;
  const selectedMinute = parsed?.minutes;
  const minuteOptions = getMinuteOptions(minuteStep, selectedMinute);
  const formattedLabel = parsed
    ? formatTimeParts(parsed.hours, parsed.minutes)
    : (placeholder ?? t.timePicker.placeholder);

  useEffect(() => {
    if (!open) {
      return;
    }

    const frameId = requestAnimationFrame(() => {
      for (const container of [hoursListRef.current, minutesListRef.current]) {
        if (!container) {
          continue;
        }
        const activeButton = container.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
        if (!activeButton) {
          continue;
        }
        const targetTop =
          activeButton.offsetTop - (container.clientHeight - activeButton.clientHeight) / 2;
        container.scrollTop = Math.max(0, targetTop);
      }
    });

    return () => {
      cancelAnimationFrame(frameId);
    };
  }, [open]);

  function handleSelectHour(hour: number) {
    onChange(formatTimeParts(hour, selectedMinute ?? 0));
  }

  function handleSelectMinute(minute: number) {
    onChange(formatTimeParts(selectedHour ?? 9, minute));
    setOpen(false);
  }

  function handlePresetClick(presetValue: string) {
    onChange(presetValue);
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={setOpen} modal={modal}>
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
            !parsed && "text-muted-foreground",
            className,
          )}
        >
          <span id={valueId} className="truncate">
            {formattedLabel}
          </span>
          <Clock className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>
      </PopoverTrigger>

      {name ? <input type="hidden" name={name} value={value} /> : null}

      <PopoverContent
        align={align}
        aria-label={ariaLabel ?? t.timePicker.placeholder}
        onOpenAutoFocus={(event) => {
          if (presets && presets.length > 0) {
            return;
          }
          const activeHour =
            hoursListRef.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
          if (activeHour) {
            event.preventDefault();
            activeHour.focus();
          }
        }}
        onEscapeKeyDown={(event) => {
          event.stopPropagation();
        }}
        className="w-[260px]"
      >
        {presets && presets.length > 0 ? (
          <div className="grid grid-cols-4 gap-1.5 border-b border-border p-2.5">
            {presets.map((preset) => {
              const active = preset === value;
              return (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handlePresetClick(preset)}
                  className={cn(
                    "tabular-nums min-h-9 rounded-full border px-2 text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-[30px]",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground",
                  )}
                >
                  {preset}
                </button>
              );
            })}
          </div>
        ) : null}

        <div className="grid grid-cols-2 divide-x divide-border">
          <div className="flex flex-col">
            <div className="border-b border-border px-2.5 py-1.5 text-center text-[12px] font-medium text-muted-foreground">
              {t.timePicker.hours}
            </div>
            <div ref={hoursListRef} className="relative max-h-52 space-y-0.5 overflow-y-auto p-1.5">
              {HOURS_24.map((hour) => {
                const label = String(hour).padStart(2, "0");
                const active = hour === selectedHour;
                return (
                  <button
                    key={hour}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectHour(hour)}
                    className={cn(
                      "tabular-nums flex h-9 w-full items-center justify-center rounded-[var(--radius-sm)] text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? "bg-primary font-semibold text-primary-foreground"
                        : "text-foreground hover:bg-accent hover:text-accent-foreground",
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col">
            <div className="border-b border-border px-2.5 py-1.5 text-center text-[12px] font-medium text-muted-foreground">
              {t.timePicker.minutes}
            </div>
            <div
              ref={minutesListRef}
              className="relative max-h-52 space-y-0.5 overflow-y-auto p-1.5"
            >
              {minuteOptions.map((minute) => {
                const label = String(minute).padStart(2, "0");
                const active = minute === selectedMinute;
                return (
                  <button
                    key={minute}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectMinute(minute)}
                    className={cn(
                      "tabular-nums flex h-9 w-full items-center justify-center rounded-[var(--radius-sm)] text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? "bg-primary font-semibold text-primary-foreground"
                        : "text-foreground hover:bg-accent hover:text-accent-foreground",
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
