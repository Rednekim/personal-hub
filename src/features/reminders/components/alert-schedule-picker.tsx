"use client";

import { Check, Plus, X } from "lucide-react";
import { useRef } from "react";
import { flushSync } from "react-dom";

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
  type CustomAlertDraft,
  formatAlertOffsetLabel,
  parseCustomOffset,
  withPendingCustomAlert,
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

interface CustomOffsetInputsProps {
  inputId?: string;
  inputRef: React.Ref<HTMLInputElement>;
  required?: boolean;
  draft: CustomAlertDraft;
  unitOrder: readonly AlertOffsetUnit[];
  onChange: (next: CustomAlertDraft) => void;
  children?: React.ReactNode;
}

function CustomOffsetInputs({
  inputId,
  inputRef,
  required,
  draft,
  unitOrder,
  onChange,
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
        ref={inputRef}
        id={inputId}
        required={required}
        aria-label={`${t.reminders.customTimingChip} value`}
        type="number"
        min={1}
        max={24}
        value={draft.text}
        onChange={(event) => onChange({ ...draft, text: event.target.value })}
        onBlur={() => {
          // Limit only once typing is over, and leave an empty field empty.
          const value = parseCustomOffset(draft.text);
          onChange({ ...draft, text: value === null ? "" : String(value) });
        }}
        className="tabular-nums w-20"
      />
      <Select
        aria-label={`${t.reminders.customTimingChip} unit`}
        value={draft.unit}
        onChange={(event) => {
          if (isAlertOffsetUnit(event.target.value)) {
            onChange({ ...draft, unit: event.target.value });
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
  /** What saving now would send. */
  alerts: AlertOffsetInput[];
  deadlineAlerts: AlertOffsetInput[];
  oneOffAlert: AlertOffsetInput;
  deadlineCustom: CustomAlertDraft | null;
  oneOffCustom: CustomAlertDraft | null;
  onDeadlineAlertsChange: (next: AlertOffsetInput[]) => void;
  onOneOffAlertChange: (next: AlertOffsetInput) => void;
  onDeadlineCustomChange: (next: CustomAlertDraft | null) => void;
  onOneOffCustomChange: (next: CustomAlertDraft | null) => void;
  onManualEdit: () => void;
}

/** Advance-alert offset selector with preset chips, shared custom offset inputs, and live schedule preview. */
export function AlertSchedulePicker({
  kind,
  dueAt,
  nowMs,
  storedAlerts,
  alerts,
  deadlineAlerts,
  oneOffAlert,
  deadlineCustom,
  oneOffCustom,
  onDeadlineAlertsChange,
  onOneOffAlertChange,
  onDeadlineCustomChange,
  onOneOffCustomChange,
  onManualEdit,
}: AlertSchedulePickerProps) {
  const { locale, t } = useLocale();
  const customInputRef = useRef<HTMLInputElement>(null);

  const customDeadlineAlerts = deadlineAlerts.filter((alert) => !isDeadlinePreset(alert));

  const previewSchedule = Number.isNaN(dueAt.getTime()) ? [] : buildScheduledAlerts(dueAt, alerts);
  const atDueTimeSelected = alerts.some((alert) => alert.offsetValue === 0);

  // An open custom row holds one of the six slots, so its value is never left out.
  const deadlineSlotsFull = deadlineAlerts.length + (deadlineCustom ? 1 : 0) >= 6;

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
    onDeadlineAlertsChange([...deadlineAlerts, target]);
  }

  function handleAddCustomAlert() {
    if (!deadlineCustom || parseCustomOffset(deadlineCustom.text) === null) {
      return;
    }
    onManualEdit();
    onDeadlineAlertsChange(withPendingCustomAlert(deadlineAlerts, deadlineCustom));
    onDeadlineCustomChange(null);
  }

  /** Renders the opened row at once, so its field can take the focus with its text selected. */
  function openCustomRow(open: () => void) {
    flushSync(open);
    customInputRef.current?.focus();
    customInputRef.current?.select();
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
          {alerts.length}{" "}
          {alerts.length === 1 ? t.reminders.alertSingular : t.reminders.alertPlural}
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
                  disabled={!active && deadlineSlotsFull}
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
                      aria-label={`${t.reminders.removeAlert} ${label}`}
                      onClick={() => toggleDeadlineAlert(alert)}
                      className="-mr-1 inline-flex h-6 w-6 items-center justify-center rounded-full text-primary-foreground/80 hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  ) : null}
                </span>
              );
            })}

            {!deadlineCustom && deadlineAlerts.length < 6 ? (
              <ToggleChip
                size="md"
                dashed
                aria-pressed={undefined}
                onClick={() =>
                  openCustomRow(() => onDeadlineCustomChange({ text: "3", unit: "days" }))
                }
                className="gap-1"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.reminders.customTimingChip}</span>
              </ToggleChip>
            ) : null}
          </div>

          {deadlineCustom ? (
            <CustomOffsetInputs
              inputRef={customInputRef}
              draft={deadlineCustom}
              unitOrder={["months", "weeks", "days", "hours"]}
              onChange={onDeadlineCustomChange}
            >
              <Button type="button" variant="outline" size="sm" onClick={handleAddCustomAlert}>
                {t.reminders.addAlert}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onDeadlineCustomChange(null)}
              >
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
                !oneOffCustom &&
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
                    onOneOffCustomChange(null);
                  }}
                >
                  {active ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                  <span>{label}</span>
                </ToggleChip>
              );
            })}

            <ToggleChip
              size="md"
              active={oneOffCustom !== null}
              dashed={!oneOffCustom}
              onClick={() => {
                if (oneOffCustom) {
                  return;
                }
                onManualEdit();
                openCustomRow(() =>
                  // The field starts at 1 at least, so "At due time" cannot carry over into it.
                  onOneOffCustomChange({
                    text: String(Math.max(1, oneOffAlert.offsetValue)),
                    unit: oneOffAlert.offsetUnit,
                  }),
                );
              }}
            >
              {oneOffCustom ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
              <span>{t.reminders.customTimingChip}</span>
            </ToggleChip>
          </div>

          {oneOffCustom ? (
            <CustomOffsetInputs
              inputId="sheet-oneoff-value"
              inputRef={customInputRef}
              required
              draft={oneOffCustom}
              unitOrder={["hours", "days", "weeks", "months"]}
              onChange={onOneOffCustomChange}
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
