"use client";

import type { VariantProps } from "class-variance-authority";
import type * as React from "react";
import { useId } from "react";

import { inputVariants } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ToggleChip } from "@/components/ui/toggle-chip";
import { cn } from "@/lib/utils";

export interface PickerFieldPreset {
  label: string;
  value: string;
}

export interface PickerFieldProps
  extends
    Pick<VariantProps<typeof inputVariants>, "controlSize">,
    Pick<React.AriaAttributes, "aria-describedby"> {
  open: boolean;
  onOpenChange: (nextOpen: boolean) => void;
  modal?: boolean;
  align?: "start" | "center" | "end";
  id?: string;
  value: string;
  hasValue: boolean;
  displayLabel: string;
  suppressHydrationWarning?: boolean;
  popoverAriaLabel: string;
  icon: React.ReactNode;
  presets?: readonly PickerFieldPreset[];
  presetsLayout?: "wrap" | "grid";
  onSelectPreset?: (presetValue: string) => void;
  onOpenAutoFocus?: React.ComponentPropsWithoutRef<typeof PopoverContent>["onOpenAutoFocus"];
  className?: string;
  contentClassName?: string;
  children: React.ReactNode;
}

/** Shared Radix Popover trigger, Escape guard, and preset strip for DatePicker and TimePicker. */
export function PickerField({
  open,
  onOpenChange,
  modal = false,
  align = "start",
  id,
  value,
  hasValue,
  displayLabel,
  suppressHydrationWarning = false,
  popoverAriaLabel,
  icon,
  controlSize,
  presets,
  presetsLayout = "wrap",
  onSelectPreset,
  onOpenAutoFocus,
  className,
  contentClassName,
  children,
  "aria-describedby": describedBy,
}: PickerFieldProps) {
  const valueId = useId();

  return (
    <Popover open={open} onOpenChange={onOpenChange} modal={modal}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          aria-describedby={describedBy ? `${valueId} ${describedBy}` : valueId}
          className={cn(
            inputVariants({ controlSize }),
            "tabular-nums inline-flex items-center justify-between gap-2 text-left font-normal",
            !hasValue && "text-muted-foreground",
            className,
          )}
        >
          <span
            id={valueId}
            suppressHydrationWarning={suppressHydrationWarning}
            className="truncate"
          >
            {displayLabel}
          </span>
          {icon}
        </button>
      </PopoverTrigger>

      <PopoverContent
        align={align}
        aria-label={popoverAriaLabel}
        onOpenAutoFocus={onOpenAutoFocus}
        onEscapeKeyDown={(event) => {
          event.stopPropagation();
        }}
        className={contentClassName}
      >
        {presets && presets.length > 0 && onSelectPreset ? (
          <div
            className={
              presetsLayout === "grid"
                ? "grid grid-cols-4 gap-1.5 border-b border-border p-2.5"
                : "flex w-0 min-w-full flex-wrap gap-1.5 border-b border-border p-2.5"
            }
          >
            {presets.map((preset) => {
              const active = preset.value === value;
              return (
                <ToggleChip
                  key={`${preset.label}-${preset.value}`}
                  size="sm"
                  active={active}
                  onClick={() => onSelectPreset(preset.value)}
                  className={presetsLayout === "grid" ? "tabular-nums px-2" : undefined}
                >
                  {preset.label}
                </ToggleChip>
              );
            })}
          </div>
        ) : null}

        {children}
      </PopoverContent>
    </Popover>
  );
}
