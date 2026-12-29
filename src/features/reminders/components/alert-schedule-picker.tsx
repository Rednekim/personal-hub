"use client";

import { Check, Plus, X } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { ToggleChip } from "@/components/ui/toggle-chip";
import {
  type AlertOffsetUnit,
  isAlertOffsetUnit,
  type ReminderKind,
} from "@/features/reminders/constants";
import {
  AT_DUE_TIME_ALERT,
  buildScheduledAlerts,
  formatAlertOffsetLabel,
} from "@/features/reminders/lib/alert-schedule";
import type { ReminderAlertView } from "@/features/reminders/queries";
import type { AlertOffsetInput } from "@/features/reminders/schemas";
import { formatLocalDateTime } from "@/lib/format";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

const DEADLINE_PRESETS: readonly AlertOffsetInput[] = [
  AT_DUE_TIME_ALERT,
  { offsetValue: 2, offsetUnit: "months" },
  { offsetValue: 1, offsetUnit: "months" },
  { offsetValue: 2, offsetUnit: "weeks" },
  { offsetValue: 1, offsetUnit: "weeks" },
  { offsetValue: 2, offsetUnit: "days" },
];

const ONE_OFF_PRESETS: readonly AlertOffsetInput[] = [
  AT_DUE_TIME_ALERT,
  { offsetValue: 2, offsetUnit: "hours" },
  { offsetValue: 1, offsetUnit: "days" },
  { offsetValue: 3, offsetUnit: "days" },
  { offsetValue: 1, offsetUnit: "weeks" },
];

export function isOneOffPreset(alert: AlertOffsetInput): boolean {
  return ONE_OFF_PRESETS.some(
    (preset) => preset.offsetValue === alert.offsetValue && preset.offsetUnit === alert.offsetUnit,
  );
}

function isDeadlinePreset(alert: AlertOffsetInput): boolean {
  return DEADLINE_PRESETS.some(
    (preset) => preset.offsetValue === alert.offsetValue && preset.offsetUnit === alert.offsetUnit,
  );
}

function clampAlertOffsetValue(value: number): number {
  if (!Number.isFinite(value)) {
    return 1;
  }
  return Math.min(24, Math.max(1, Math.trunc(value)));
}

interface CustomOffsetInputsProps {
  inputId?: string;
  value: number;
  unit: AlertOffsetUnit;
  unitOrder: readonly AlertOffsetUnit[];
  onValueChange: (nextValue: number) => void;
  onUnitChange: (nextUnit: AlertOffsetUnit) => void;
  children?: React.ReactNode;
}

function CustomOffsetInputs({
  inputId,
  value,
  unit,
  unitOrder,
  onValueChange,
  onUnitChange,
  children,
}: CustomOffsetInputsProps) {
  const { t } = useLocale();
  const unitLabels: Record<AlertOffsetUnit, string> = {
    months: t.reminders.unitMonthsBefore,
    weeks: t.reminders.unitWeeksBefore,
    days: t.reminders.unitDaysBefore,
    hours: t.reminders.unitHoursBefore,
  };

  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      <Input
        id={inputId}
        aria-label={`${t.reminders.customTimingChip} value`}
        type="number"
        min={1}
        max={24}
        value={value}
        onChange={(event) => onValueChange(clampAlertOffsetValue(Number(event.target.value)))}
        className="tabular-nums w-20"
      />
      <Select
        aria-label={`${t.reminders.customTimingChip} unit`}
        value={unit}
        onChange={(event) => {
          if (isAlertOffsetUnit(event.target.value)) {
            onUnitChange(event.target.value);
          }
        }}
      >
        {unitOrder.map((option) => (
          <option key={option} value={option}>
            {unitLabels[option]}
          </option>
        ))}
      </Select>
      {children}
    </div>
  );
}

interface AlertSchedulePickerProps {
  kind: ReminderKind;
  dueAt: Date;
  nowMs: number;
  /** The alerts saved on the reminder being edited. */
  storedAlerts?: ReminderAlertView[];
  deadlineAlerts: AlertOffsetInput[];
  oneOffAlert: AlertOffsetInput;
  oneOffCustomOpen: boolean;
  onDeadlineAlertsChange: (next: AlertOffsetInput[]) => void;
  onOneOffAlertChange: (next: AlertOffsetInput) => void;
  onOneOffCustomOpenChange: (open: boolean) => void;
  onManualEdit: () => void;
}

/** Advance-alert offset selector with preset chips, shared custom offset inputs, and live schedule preview. */
export function AlertSchedulePicker({
  kind,
  dueAt,
  nowMs,
  storedAlerts,
  deadlineAlerts,
  oneOffAlert,
  oneOffCustomOpen,
  onDeadlineAlertsChange,
  onOneOffAlertChange,
  onOneOffCustomOpenChange,
  onManualEdit,
}: AlertSchedulePickerProps) {
  const { locale, t } = useLocale();
  const [customOpen, setCustomOpen] = useState(false);
  const [customValue, setCustomValue] = useState(3);
  const [customUnit, setCustomUnit] = useState<AlertOffsetUnit>("days");

  const customDeadlineAlerts = deadlineAlerts.filter((alert) => !isDeadlinePreset(alert));
  const activeAlerts = kind === "deadline" ? deadlineAlerts : [oneOffAlert];

  const previewSchedule = Number.isNaN(dueAt.getTime())
    ? []
    : buildScheduledAlerts(dueAt, activeAlerts);
  const atDueTimeSelected = activeAlerts.some((alert) => alert.offsetValue === 0);

  function toggleDeadlineAlert(target: AlertOffsetInput) {
    onManualEdit();
    const exists = deadlineAlerts.some(
      (item) => item.offsetValue === target.offsetValue && item.offsetUnit === target.offsetUnit,
    );
    if (exists) {
      if (deadlineAlerts.length === 1) {
        return;
      }
      onDeadlineAlertsChange(
        deadlineAlerts.filter(
          (item) =>
            !(item.offsetValue === target.offsetValue && item.offsetUnit === target.offsetUnit),
        ),
      );
      return;
    }
    if (deadlineAlerts.length >= 6) {
      return;
    }
    onDeadlineAlertsChange([...deadlineAlerts, target]);
  }

  function handleAddCustomAlert() {
    const safeValue = clampAlertOffsetValue(customValue);
    if (deadlineAlerts.length >= 6) {
      return;
    }
    onManualEdit();
    const exists = deadlineAlerts.some(
      (item) => item.offsetValue === safeValue && item.offsetUnit === customUnit,
    );
    if (!exists) {
      onDeadlineAlertsChange([
        ...deadlineAlerts,
        { offsetValue: safeValue, offsetUnit: customUnit },
      ]);
    }
    setCustomValue(safeValue);
    setCustomOpen(false);
  }

  return (
    <div className="space-y-3 border-t border-border pt-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-sans text-[14px] font-semibold text-foreground">
            {t.reminders.whenAlertsHeading}
          </h3>
          <p className="text-[12.5px] text-muted-foreground">{t.reminders.whenAlertsHint}</p>
        </div>
        <Badge variant="neutral" size="sm">
          {activeAlerts.length}{" "}
          {activeAlerts.length === 1 ? t.reminders.alertSingular : t.reminders.alertPlural}
        </Badge>
      </div>

      {kind === "deadline" ? (
        <div className="space-y-2.5">
          <div className="flex flex-wrap gap-2">
            {DEADLINE_PRESETS.map((preset) => {
              const label = formatAlertOffsetLabel(preset.offsetValue, preset.offsetUnit, locale);
              const active = deadlineAlerts.some(
                (item) =>
                  item.offsetValue === preset.offsetValue && item.offsetUnit === preset.offsetUnit,
              );
              return (
                <ToggleChip
                  key={label}
                  size="md"
                  active={active}
                  onClick={() => toggleDeadlineAlert(preset)}
                >
                  {active ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                  <span>{label}</span>
                </ToggleChip>
              );
            })}

            {customDeadlineAlerts.map((alert) => {
              const label = formatAlertOffsetLabel(alert.offsetValue, alert.offsetUnit, locale);
              return (
                <span
                  key={label}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-primary bg-primary px-3 text-[13px] font-medium text-primary-foreground"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{label}</span>
                  {deadlineAlerts.length > 1 ? (
                    <button
                      type="button"
                      aria-label={`${t.reminders.removeAttachment} ${label}`}
                      onClick={() => toggleDeadlineAlert(alert)}
                      className="-mr-1 inline-flex h-6 w-6 items-center justify-center rounded-full text-primary-foreground/80 hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  ) : null}
                </span>
              );
            })}

            {!customOpen && deadlineAlerts.length < 6 ? (
              <ToggleChip
                size="md"
                dashed
                aria-pressed={undefined}
                onClick={() => setCustomOpen(true)}
                className="gap-1"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.reminders.customTimingChip}</span>
              </ToggleChip>
            ) : null}
          </div>

          {customOpen ? (
            <CustomOffsetInputs
              value={customValue}
              unit={customUnit}
              unitOrder={["months", "weeks", "days", "hours"]}
              onValueChange={setCustomValue}
              onUnitChange={setCustomUnit}
            >
              <Button type="button" variant="outline" size="sm" onClick={handleAddCustomAlert}>
                {t.reminders.addAlert}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setCustomOpen(false)}>
                {t.reminders.cancel}
              </Button>
            </CustomOffsetInputs>
          ) : null}
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="flex flex-wrap gap-2">
            {ONE_OFF_PRESETS.map((preset) => {
              const label = formatAlertOffsetLabel(preset.offsetValue, preset.offsetUnit, locale);
              const active =
                !oneOffCustomOpen &&
                oneOffAlert.offsetValue === preset.offsetValue &&
                oneOffAlert.offsetUnit === preset.offsetUnit;
              return (
                <ToggleChip
                  key={label}
                  size="md"
                  active={active}
                  onClick={() => {
                    onManualEdit();
                    onOneOffAlertChange(preset);
                    onOneOffCustomOpenChange(false);
                  }}
                >
                  {active ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                  <span>{label}</span>
                </ToggleChip>
              );
            })}

            <ToggleChip
              size="md"
              active={oneOffCustomOpen}
              dashed={!oneOffCustomOpen}
              onClick={() => {
                onManualEdit();
                // The field starts at 1, so "At due time" cannot carry over into it.
                onOneOffAlertChange({
                  ...oneOffAlert,
                  offsetValue: Math.max(1, oneOffAlert.offsetValue),
                });
                onOneOffCustomOpenChange(true);
              }}
            >
              {oneOffCustomOpen ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
              <span>{t.reminders.customTimingChip}</span>
            </ToggleChip>
          </div>

          {oneOffCustomOpen ? (
            <CustomOffsetInputs
              inputId="sheet-oneoff-value"
              value={Math.max(1, oneOffAlert.offsetValue)}
              unit={oneOffAlert.offsetUnit}
              unitOrder={["hours", "days", "weeks", "months"]}
              onValueChange={(nextValue) =>
                onOneOffAlertChange({ ...oneOffAlert, offsetValue: nextValue })
              }
              onUnitChange={(nextUnit) =>
                onOneOffAlertChange({ ...oneOffAlert, offsetUnit: nextUnit })
              }
            />
          ) : null}
        </div>
      )}

      {atDueTimeSelected ? (
        <p className="text-[12.5px] text-muted-foreground">{t.reminders.atDueTimeHint}</p>
      ) : null}

      {/* Live send-schedule preview */}
      {previewSchedule.length > 0 ? (
        <div className="space-y-1.5 pt-1">
          <p className="text-[12px] font-medium text-muted-foreground">
            {t.reminders.schedulePreviewHeading}
          </p>
          <ul className="space-y-1.5">
            {previewSchedule.map((spec) => {
              const localTrigger = formatLocalDateTime(spec.triggerAt, locale);
              // A saved alert that is unchanged is kept, so it was sent or still will be.
              const kept = storedAlerts?.find(
                (stored) =>
                  stored.offsetValue === spec.offsetValue &&
                  stored.offsetUnit === spec.offsetUnit &&
                  stored.triggerAt === spec.triggerAt.toISOString(),
              );
              const isPast = spec.triggerAt.getTime() < nowMs;
              const willNotSend = isPast && !kept;
              const pastLabel = kept?.sentAt
                ? t.reminders.sentPrefix
                : kept
                  ? t.reminders.pendingDispatchStatus
                  : t.reminders.pastAlertWarning;

              return (
                <li
                  key={`${spec.offsetValue}:${spec.offsetUnit}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] bg-muted/65 px-3 py-2 text-[13px]"
                >
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "h-2 w-2 shrink-0 rounded-full",
                        willNotSend ? "bg-accent-red" : "bg-primary",
                      )}
                    />
                    <span className="tabular-nums font-medium text-foreground">
                      {localTrigger.shortDateLabel} · {localTrigger.timeLabel}
                    </span>
                  </div>
                  <span
                    className={cn(
                      "text-[12.5px]",
                      willNotSend ? "font-medium text-destructive" : "text-muted-foreground",
                    )}
                  >
                    {isPast
                      ? pastLabel
                      : formatAlertOffsetLabel(spec.offsetValue, spec.offsetUnit, locale)}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
