"use client";

import type { VariantProps } from "class-variance-authority";
import { Clock } from "lucide-react";
import type * as React from "react";
import { useEffect, useRef, useState } from "react";

import type { inputVariants } from "@/components/ui/input";
import { PickerField } from "@/components/ui/picker-field";
import { formatTimeParts, getMinuteOptions, parseTimeParts } from "@/lib/date";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

const HOURS_24 = Array.from({ length: 24 }, (_, hour) => hour);

export interface TimePickerProps extends Pick<VariantProps<typeof inputVariants>, "controlSize"> {
  id?: string;
  value: string;
  onChange: (nextTime: string) => void;
  presets?: readonly string[];
  modal?: boolean;
  align?: "start" | "center" | "end";
  className?: string;
}

interface TimeColumnProps {
  ref: React.Ref<HTMLDivElement>;
  label: string;
  options: readonly number[];
  selected: number | undefined;
  onSelect: (value: number) => void;
}

/** One scrolling list of two-digit hours or minutes. */
function TimeColumn({ ref, label, options, selected, onSelect }: TimeColumnProps) {
  return (
    <div className="flex flex-col">
      <div className="border-b border-border px-2.5 py-1.5 text-center text-[12px] font-medium text-muted-foreground">
        {label}
      </div>
      <div ref={ref} className="relative max-h-52 space-y-0.5 overflow-y-auto p-1.5">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === selected}
            onClick={() => onSelect(option)}
            className={cn(
              "tabular-nums flex h-9 w-full items-center justify-center rounded-sm text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              option === selected
                ? "bg-primary font-semibold text-primary-foreground"
                : "text-foreground hover:bg-accent hover:text-accent-foreground",
            )}
          >
            {String(option).padStart(2, "0")}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Shared controlled 24-hour HH:MM time picker backed by Radix Popover. */
export function TimePicker({
  id,
  value,
  onChange,
  controlSize,
  presets,
  modal = false,
  align = "start",
  className,
}: TimePickerProps) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const hoursListRef = useRef<HTMLDivElement | null>(null);
  const minutesListRef = useRef<HTMLDivElement | null>(null);

  const parsed = parseTimeParts(value);
  const selectedHour = parsed?.hours;
  const selectedMinute = parsed?.minutes;
  const minuteOptions = getMinuteOptions(selectedMinute);
  const formattedLabel = parsed
    ? formatTimeParts(parsed.hours, parsed.minutes)
    : t.timePicker.placeholder;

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

  const presetItems = presets?.map((preset) => ({ label: preset, value: preset }));

  return (
    <PickerField
      open={open}
      onOpenChange={setOpen}
      modal={modal}
      align={align}
      id={id}
      value={value}
      hasValue={Boolean(parsed)}
      displayLabel={formattedLabel}
      popoverAriaLabel={t.timePicker.placeholder}
      controlSize={controlSize}
      icon={<Clock className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
      presets={presetItems}
      presetsLayout="grid"
      onSelectPreset={handlePresetClick}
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
      className={className}
      contentClassName="w-[260px]"
    >
      <div className="grid grid-cols-2 divide-x divide-border">
        <TimeColumn
          ref={hoursListRef}
          label={t.timePicker.hours}
          options={HOURS_24}
          selected={selectedHour}
          onSelect={handleSelectHour}
        />
        <TimeColumn
          ref={minutesListRef}
          label={t.timePicker.minutes}
          options={minuteOptions}
          selected={selectedMinute}
          onSelect={handleSelectMinute}
        />
      </div>
    </PickerField>
  );
}
