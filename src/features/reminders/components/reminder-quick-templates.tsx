"use client";

import { CalendarClock, CalendarPlus, Plus, Receipt } from "lucide-react";

import type { AlertOffsetInput, ReminderKind } from "@/features/reminders/schemas";
import { getLocalIsoDateMonthOffset, getLocalIsoDateOffset } from "@/lib/date";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

export type ReminderTemplateId = "bill" | "deadline" | "appointment";

export interface ReminderDraftPreset {
  templateId?: ReminderTemplateId;
  title?: string;
  titlePlaceholder?: string;
  kind: ReminderKind;
  dueDate: string;
  dueTime: string;
  alerts: AlertOffsetInput[];
}

interface ReminderQuickTemplatesProps {
  onSelectPreset: (preset: ReminderDraftPreset) => void;
  activeTemplateId?: ReminderTemplateId | null;
  compact?: boolean;
  className?: string;
}

/** Compact rounded-full quick-start presets (+ Bill, + Deadline, + Appointment) without boilerplate titles. */
export function ReminderQuickTemplates({
  onSelectPreset,
  activeTemplateId = null,
  compact = false,
  className,
}: ReminderQuickTemplatesProps) {
  const { t } = useLocale();

  const items: Array<{
    id: ReminderTemplateId;
    label: string;
    icon: typeof Receipt;
    buildPreset: () => ReminderDraftPreset;
  }> = [
    {
      id: "bill",
      label: t.reminders.templateBillLabel,
      icon: Receipt,
      buildPreset: () => ({
        templateId: "bill",
        title: "",
        titlePlaceholder: t.reminders.templateBillPlaceholder,
        kind: "one_off",
        dueDate: getLocalIsoDateOffset(3),
        dueTime: "09:00",
        alerts: [{ offsetValue: 1, offsetUnit: "days" }],
      }),
    },
    {
      id: "deadline",
      label: t.reminders.templateDeadlineLabel,
      icon: CalendarClock,
      buildPreset: () => ({
        templateId: "deadline",
        title: "",
        titlePlaceholder: t.reminders.templateDeadlinePlaceholder,
        kind: "deadline",
        dueDate: getLocalIsoDateMonthOffset(1),
        dueTime: "09:00",
        alerts: [
          { offsetValue: 1, offsetUnit: "months" },
          { offsetValue: 1, offsetUnit: "weeks" },
          { offsetValue: 2, offsetUnit: "days" },
        ],
      }),
    },
    {
      id: "appointment",
      label: t.reminders.templateAppointmentLabel,
      icon: CalendarPlus,
      buildPreset: () => ({
        templateId: "appointment",
        title: "",
        titlePlaceholder: t.reminders.templateAppointmentPlaceholder,
        kind: "one_off",
        dueDate: getLocalIsoDateOffset(1),
        dueTime: "09:00",
        alerts: [{ offsetValue: 2, offsetUnit: "hours" }],
      }),
    },
  ];

  return (
    <fieldset
      aria-label={t.reminders.quickTemplatesLabel}
      className={cn("flex flex-wrap items-center gap-2", className)}
    >
      {!compact ? (
        <span className="sr-only sm:not-sr-only sm:text-[13px] sm:font-medium sm:text-muted-foreground">
          {t.reminders.quickTemplatesLabel}
        </span>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activeTemplateId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={activeTemplateId ? isActive : undefined}
              onClick={() => onSelectPreset(item.buildPreset())}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                compact ? "min-h-9 text-[12.5px]" : "min-h-11 text-[13px] sm:min-h-8",
                isActive
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-foreground hover:bg-muted",
              )}
            >
              <Plus className="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden="true" />
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
