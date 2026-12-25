"use client";

import { Bell, BellRing, Check, CheckCircle2, Circle, Paperclip, Plus, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Input, Select, Textarea } from "@/components/ui/input";
import { TimePicker } from "@/components/ui/time-picker";
import { createReminderAction, updateReminderAction } from "@/features/reminders/actions";
import {
  buildScheduledAlerts,
  formatAlertOffsetLabel,
} from "@/features/reminders/lib/alert-schedule";
import type { ReminderView } from "@/features/reminders/queries";
import type { AlertOffsetInput, AlertOffsetUnit, ReminderKind } from "@/features/reminders/schemas";
import {
  formatTimeParts,
  getLocalIsoDateMonthOffset,
  getLocalIsoDateOffset,
  parseLocalIsoDate,
  parseTimeParts,
  toLocalIsoDate,
} from "@/lib/date";
import { formatLocalDateTime } from "@/lib/format";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

import {
  type ReminderDraftPreset,
  ReminderQuickTemplates,
  type ReminderTemplateId,
} from "./reminder-quick-templates";

const DEADLINE_PRESETS: AlertOffsetInput[] = [
  { offsetValue: 2, offsetUnit: "months" },
  { offsetValue: 1, offsetUnit: "months" },
  { offsetValue: 2, offsetUnit: "weeks" },
  { offsetValue: 1, offsetUnit: "weeks" },
  { offsetValue: 2, offsetUnit: "days" },
];

const ONE_OFF_PRESETS: AlertOffsetInput[] = [
  { offsetValue: 2, offsetUnit: "hours" },
  { offsetValue: 1, offsetUnit: "days" },
  { offsetValue: 3, offsetUnit: "days" },
  { offsetValue: 1, offsetUnit: "weeks" },
];

const REMINDER_TIME_PRESETS = ["08:00", "09:00", "12:00", "18:00"] as const;

function isDeadlinePreset(alert: AlertOffsetInput): boolean {
  return DEADLINE_PRESETS.some(
    (preset) => preset.offsetValue === alert.offsetValue && preset.offsetUnit === alert.offsetUnit,
  );
}

function isOneOffPreset(alert: AlertOffsetInput): boolean {
  return ONE_OFF_PRESETS.some(
    (preset) => preset.offsetValue === alert.offsetValue && preset.offsetUnit === alert.offsetUnit,
  );
}

function clampAlertOffsetValue(value: number): number {
  if (!Number.isFinite(value)) {
    return 1;
  }
  return Math.min(24, Math.max(1, Math.trunc(value)));
}

/** Converts local date + time strings into UTC date + time strings for server persistence. */
export function localDateTimeToUtcParts(
  localDate: string,
  localTime: string,
): { dueDate: string; dueTime: string } {
  const parsedDate = parseLocalIsoDate(localDate);
  const parsedTime = parseTimeParts(localTime);
  if (!parsedDate || !parsedTime) {
    return { dueDate: localDate, dueTime: localTime || "09:00" };
  }
  const local = new Date(
    parsedDate.getFullYear(),
    parsedDate.getMonth(),
    parsedDate.getDate(),
    parsedTime.hours,
    parsedTime.minutes,
    0,
    0,
  );
  if (Number.isNaN(local.getTime())) {
    return { dueDate: localDate, dueTime: localTime || "09:00" };
  }
  const utcMonth = String(local.getUTCMonth() + 1).padStart(2, "0");
  const utcDay = String(local.getUTCDate()).padStart(2, "0");
  return {
    dueDate: `${local.getUTCFullYear()}-${utcMonth}-${utcDay}`,
    dueTime: formatTimeParts(local.getUTCHours(), local.getUTCMinutes()),
  };
}

interface ReminderFormProps {
  mode: "create" | "edit";
  initialReminder?: ReminderView | null;
  initialDraft?: Partial<ReminderDraftPreset>;
  deliveryCapabilities?: {
    emailLive: boolean;
    pushLive: boolean;
  };
  pushSubscriptionCount?: number;
  onSuccess: (reminderId: string) => void;
  onCancel: () => void;
}

/** Guided timeline create and edit reminder form rendered inside the Reminders slide-over sheet. */
export function ReminderForm({
  mode,
  initialReminder,
  initialDraft,
  deliveryCapabilities,
  pushSubscriptionCount = 0,
  onSuccess,
  onCancel,
}: ReminderFormProps) {
  const { locale, t } = useLocale();
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  const initialDueObj = initialReminder ? new Date(initialReminder.dueAt) : null;
  const initialKind: ReminderKind = initialReminder?.kind ?? initialDraft?.kind ?? "one_off";

  const [activeTemplateId, setActiveTemplateId] = useState<ReminderTemplateId | null>(
    mode === "create" ? (initialDraft?.templateId ?? null) : null,
  );
  const [titlePlaceholder, setTitlePlaceholder] = useState<string | null>(
    mode === "create" ? (initialDraft?.titlePlaceholder ?? null) : null,
  );
  const [kind, setKind] = useState<ReminderKind>(initialKind);
  const [title, setTitle] = useState(initialReminder?.title ?? initialDraft?.title ?? "");
  const [dueDate, setDueDate] = useState(
    initialDueObj
      ? toLocalIsoDate(initialDueObj)
      : (initialDraft?.dueDate ?? getLocalIsoDateOffset(initialKind === "one_off" ? 1 : 7)),
  );
  const [dueTime, setDueTime] = useState(
    initialDueObj
      ? formatTimeParts(initialDueObj.getHours(), initialDueObj.getMinutes())
      : (initialDraft?.dueTime ?? "09:00"),
  );
  const [notes, setNotes] = useState(initialReminder?.notes ?? "");
  const [notifyEmail, setNotifyEmail] = useState(initialReminder?.notifyEmail ?? true);
  const [notifyPush, setNotifyPush] = useState(initialReminder?.notifyPush ?? true);

  const initialDeadlineAlerts: AlertOffsetInput[] =
    initialReminder && initialReminder.kind === "deadline" && initialReminder.alerts.length > 0
      ? initialReminder.alerts.map((a) => ({
          offsetValue: a.offsetValue,
          offsetUnit: a.offsetUnit as AlertOffsetUnit,
        }))
      : initialDraft?.kind === "deadline" && initialDraft.alerts && initialDraft.alerts.length > 0
        ? initialDraft.alerts
        : [
            { offsetValue: 1, offsetUnit: "months" },
            { offsetValue: 1, offsetUnit: "weeks" },
            { offsetValue: 2, offsetUnit: "days" },
          ];

  const initialOneOffAlert: AlertOffsetInput =
    initialReminder && initialReminder.kind === "one_off" && initialReminder.alerts[0]
      ? {
          offsetValue: initialReminder.alerts[0].offsetValue,
          offsetUnit: initialReminder.alerts[0].offsetUnit as AlertOffsetUnit,
        }
      : initialDraft?.kind === "one_off" && initialDraft.alerts?.[0]
        ? initialDraft.alerts[0]
        : { offsetValue: 1, offsetUnit: "days" };

  const [deadlineAlerts, setDeadlineAlerts] = useState<AlertOffsetInput[]>(initialDeadlineAlerts);
  const [oneOffAlert, setOneOffAlert] = useState<AlertOffsetInput>(initialOneOffAlert);
  const [oneOffCustomOpen, setOneOffCustomOpen] = useState(
    () => !isOneOffPreset(initialOneOffAlert),
  );
  const [customOpen, setCustomOpen] = useState(false);
  const [customValue, setCustomValue] = useState(3);
  const [customUnit, setCustomUnit] = useState<AlertOffsetUnit>("days");
  const [selectedFilename, setSelectedFilename] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nowMs] = useState(() => Date.now());

  const customDeadlineAlerts = deadlineAlerts.filter((alert) => !isDeadlinePreset(alert));
  const activeAlerts = kind === "deadline" ? deadlineAlerts : [oneOffAlert];

  const utcPreviewParts = localDateTimeToUtcParts(dueDate, dueTime);
  const previewDueDateObj = new Date(
    `${utcPreviewParts.dueDate}T${utcPreviewParts.dueTime}:00.000Z`,
  );
  const previewSchedule = Number.isNaN(previewDueDateObj.getTime())
    ? []
    : buildScheduledAlerts(previewDueDateObj, activeAlerts);

  function applyTemplatePreset(preset: ReminderDraftPreset) {
    setActiveTemplateId(preset.templateId ?? null);
    setTitlePlaceholder(preset.titlePlaceholder ?? null);
    setKind(preset.kind);
    setDueDate(preset.dueDate);
    setDueTime(preset.dueTime);
    if (preset.kind === "deadline" && preset.alerts.length > 0) {
      setDeadlineAlerts(preset.alerts);
    } else if (preset.alerts[0]) {
      setOneOffAlert(preset.alerts[0]);
      setOneOffCustomOpen(!isOneOffPreset(preset.alerts[0]));
    }
    titleInputRef.current?.focus();
  }

  function toggleDeadlineAlert(target: AlertOffsetInput) {
    setActiveTemplateId(null);
    const exists = deadlineAlerts.some(
      (item) => item.offsetValue === target.offsetValue && item.offsetUnit === target.offsetUnit,
    );
    if (exists) {
      if (deadlineAlerts.length === 1) {
        return;
      }
      setDeadlineAlerts((prev) =>
        prev.filter(
          (item) =>
            !(item.offsetValue === target.offsetValue && item.offsetUnit === target.offsetUnit),
        ),
      );
      return;
    }
    if (deadlineAlerts.length >= 6) {
      return;
    }
    setDeadlineAlerts((prev) => [...prev, target]);
  }

  function handleAddCustomAlert() {
    const safeValue = clampAlertOffsetValue(customValue);
    if (deadlineAlerts.length >= 6) {
      return;
    }
    setActiveTemplateId(null);
    const exists = deadlineAlerts.some(
      (item) => item.offsetValue === safeValue && item.offsetUnit === customUnit,
    );
    if (!exists) {
      setDeadlineAlerts((prev) => [...prev, { offsetValue: safeValue, offsetUnit: customUnit }]);
    }
    setCustomValue(safeValue);
    setCustomOpen(false);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);

    const utcParts = localDateTimeToUtcParts(dueDate, dueTime);
    const formData = new FormData();
    if (mode === "edit" && initialReminder) {
      formData.set("id", initialReminder.id);
    }
    formData.set("title", title);
    formData.set("notes", notes);
    formData.set("kind", kind);
    formData.set("dueDate", utcParts.dueDate);
    formData.set("dueTime", utcParts.dueTime);
    formData.set("notifyEmail", String(notifyEmail));
    formData.set("notifyPush", String(notifyPush));
    formData.set("alertsJson", JSON.stringify(activeAlerts));

    if (mode === "create") {
      const file = attachmentInputRef.current?.files?.[0];
      if (file) {
        formData.set("attachment", file);
      }
    }

    try {
      const result =
        mode === "edit"
          ? await updateReminderAction(formData)
          : await createReminderAction(formData);

      if (!result.ok) {
        setError(result.error);
        toast.error(result.error);
        return;
      }

      toast.success(mode === "edit" ? t.reminders.toastUpdated : t.reminders.toastCreated);
      onSuccess(result.data.id);
    } catch {
      const message = "Could not save reminder. Please try again.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  const deviceUnit =
    pushSubscriptionCount === 1 ? t.reminders.deviceSingular : t.reminders.devicePlural;
  const emailSublabel = !notifyEmail
    ? t.reminders.channelOff
    : deliveryCapabilities?.emailLive === false
      ? t.reminders.channelLogOnly
      : t.reminders.channelActive;
  const pushSublabel = !notifyPush
    ? t.reminders.channelOff
    : pushSubscriptionCount > 0
      ? `${pushSubscriptionCount} ${deviceUnit}`
      : t.reminders.channelNoDevices;

  return (
    <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
      <div className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
        {mode === "create" ? (
          <ReminderQuickTemplates
            compact
            activeTemplateId={activeTemplateId}
            onSelectPreset={applyTemplatePreset}
          />
        ) : null}

        {/* 2-card mode selector */}
        <fieldset aria-label={t.reminders.modeSelectorLabel} className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            aria-pressed={kind === "one_off"}
            onClick={() => {
              setActiveTemplateId(null);
              setKind("one_off");
            }}
            className={cn(
              "flex flex-col items-start gap-1 rounded-[var(--radius)] border p-3 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              kind === "one_off"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-background text-foreground hover:bg-muted/60",
            )}
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            <span className="text-[14px] font-semibold leading-tight">
              {t.reminders.modeOneOffTitle}
            </span>
            <span
              className={cn(
                "text-[12px] leading-snug",
                kind === "one_off" ? "text-primary-foreground/85" : "text-muted-foreground",
              )}
            >
              {t.reminders.modeOneOffSub}
            </span>
          </button>

          <button
            type="button"
            aria-pressed={kind === "deadline"}
            onClick={() => {
              setActiveTemplateId(null);
              setKind("deadline");
            }}
            className={cn(
              "flex flex-col items-start gap-1 rounded-[var(--radius)] border p-3 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              kind === "deadline"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-background text-foreground hover:bg-muted/60",
            )}
          >
            <BellRing className="h-4 w-4" aria-hidden="true" />
            <span className="text-[14px] font-semibold leading-tight">
              {t.reminders.modeDeadlineTitle}
            </span>
            <span
              className={cn(
                "text-[12px] leading-snug",
                kind === "deadline" ? "text-primary-foreground/85" : "text-muted-foreground",
              )}
            >
              {t.reminders.modeDeadlineSub}
            </span>
          </button>
        </fieldset>

        {/* Core details */}
        <div className="space-y-3.5">
          <div className="space-y-1.5">
            <label htmlFor="sheet-reminder-title" className="text-[13px] font-medium">
              {t.reminders.titleLabel}
            </label>
            <Input
              ref={titleInputRef}
              id="sheet-reminder-title"
              type="text"
              controlSize="lg"
              required
              minLength={2}
              maxLength={160}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder={
                titlePlaceholder ??
                (kind === "deadline"
                  ? t.reminders.titlePlaceholderDeadline
                  : t.reminders.titlePlaceholderOneOff)
              }
              className="w-full"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="sheet-reminder-date" className="text-[13px] font-medium">
                {t.reminders.dueDateLabel}
              </label>
              <DatePicker
                id="sheet-reminder-date"
                controlSize="lg"
                required
                modal
                value={dueDate}
                onChange={(nextDate) => {
                  setActiveTemplateId(null);
                  setDueDate(nextDate);
                }}
                presets={[
                  { label: t.datePicker.presetToday, value: getLocalIsoDateOffset(0) },
                  { label: t.datePicker.presetTomorrow, value: getLocalIsoDateOffset(1) },
                  { label: t.datePicker.presetNextWeek, value: getLocalIsoDateOffset(7) },
                  { label: t.datePicker.presetNextMonth, value: getLocalIsoDateMonthOffset(1) },
                ]}
                className="w-full"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="sheet-reminder-time" className="text-[13px] font-medium">
                {t.reminders.dueTimeLocalLabel}
              </label>
              <TimePicker
                id="sheet-reminder-time"
                controlSize="lg"
                modal
                align="end"
                value={dueTime}
                onChange={(nextTime) => {
                  setActiveTemplateId(null);
                  setDueTime(nextTime);
                }}
                presets={REMINDER_TIME_PRESETS}
                className="w-full"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="sheet-reminder-notes" className="text-[13px] font-medium">
              {t.reminders.notesLabel}
            </label>
            <Textarea
              id="sheet-reminder-notes"
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder={t.reminders.notesPlaceholder}
            />
          </div>
        </div>

        {/* Live alert timeline section */}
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
                  const label = formatAlertOffsetLabel(
                    preset.offsetValue,
                    preset.offsetUnit,
                    locale,
                  );
                  const active = deadlineAlerts.some(
                    (item) =>
                      item.offsetValue === preset.offsetValue &&
                      item.offsetUnit === preset.offsetUnit,
                  );
                  return (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleDeadlineAlert(preset)}
                      className={cn(
                        "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-input bg-background text-foreground hover:bg-muted",
                      )}
                    >
                      {active ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                      <span>{label}</span>
                    </button>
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
                  <button
                    type="button"
                    onClick={() => setCustomOpen(true)}
                    className="inline-flex min-h-9 items-center gap-1 rounded-full border border-dashed border-input bg-background px-3 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.reminders.customTimingChip}</span>
                  </button>
                ) : null}
              </div>

              {customOpen ? (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Input
                    aria-label={`${t.reminders.customTimingChip} value`}
                    type="number"
                    min={1}
                    max={24}
                    value={customValue}
                    onChange={(event) =>
                      setCustomValue(clampAlertOffsetValue(Number(event.target.value)))
                    }
                    className="tabular-nums w-20"
                  />
                  <Select
                    aria-label={`${t.reminders.customTimingChip} unit`}
                    value={customUnit}
                    onChange={(event) => setCustomUnit(event.target.value as AlertOffsetUnit)}
                  >
                    <option value="months">{t.reminders.unitMonthsBefore}</option>
                    <option value="weeks">{t.reminders.unitWeeksBefore}</option>
                    <option value="days">{t.reminders.unitDaysBefore}</option>
                    <option value="hours">{t.reminders.unitHoursBefore}</option>
                  </Select>
                  <Button type="button" variant="outline" size="sm" onClick={handleAddCustomAlert}>
                    {t.reminders.addAlert}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setCustomOpen(false)}
                  >
                    {t.reminders.cancel}
                  </Button>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-2">
                {ONE_OFF_PRESETS.map((preset) => {
                  const label = formatAlertOffsetLabel(
                    preset.offsetValue,
                    preset.offsetUnit,
                    locale,
                  );
                  const active =
                    !oneOffCustomOpen &&
                    oneOffAlert.offsetValue === preset.offsetValue &&
                    oneOffAlert.offsetUnit === preset.offsetUnit;
                  return (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setActiveTemplateId(null);
                        setOneOffAlert(preset);
                        setOneOffCustomOpen(false);
                      }}
                      className={cn(
                        "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-input bg-background text-foreground hover:bg-muted",
                      )}
                    >
                      {active ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                      <span>{label}</span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  aria-pressed={oneOffCustomOpen}
                  onClick={() => {
                    setActiveTemplateId(null);
                    setOneOffCustomOpen(true);
                  }}
                  className={cn(
                    "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    oneOffCustomOpen
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-dashed border-input bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {oneOffCustomOpen ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                  <span>{t.reminders.customTimingChip}</span>
                </button>
              </div>

              {oneOffCustomOpen ? (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Input
                    id="sheet-oneoff-value"
                    aria-label={`${t.reminders.customTimingChip} value`}
                    type="number"
                    min={1}
                    max={24}
                    value={oneOffAlert.offsetValue}
                    onChange={(event) =>
                      setOneOffAlert((prev) => ({
                        ...prev,
                        offsetValue: clampAlertOffsetValue(Number(event.target.value)),
                      }))
                    }
                    className="tabular-nums w-20"
                  />
                  <Select
                    aria-label={`${t.reminders.customTimingChip} unit`}
                    value={oneOffAlert.offsetUnit}
                    onChange={(event) =>
                      setOneOffAlert((prev) => ({
                        ...prev,
                        offsetUnit: event.target.value as AlertOffsetUnit,
                      }))
                    }
                  >
                    <option value="hours">{t.reminders.unitHoursBefore}</option>
                    <option value="days">{t.reminders.unitDaysBefore}</option>
                    <option value="weeks">{t.reminders.unitWeeksBefore}</option>
                    <option value="months">{t.reminders.unitMonthsBefore}</option>
                  </Select>
                </div>
              ) : null}
            </div>
          )}

          {/* Live send-schedule preview */}
          {previewSchedule.length > 0 ? (
            <div className="space-y-1.5 pt-1">
              <p className="text-[12px] font-medium text-muted-foreground">
                {t.reminders.schedulePreviewHeading}
              </p>
              <ul className="space-y-1.5">
                {previewSchedule.map((spec) => {
                  const localTrigger = formatLocalDateTime(spec.triggerAt, locale);
                  const isPast = spec.triggerAt.getTime() < nowMs;
                  const localizedOffset = formatAlertOffsetLabel(
                    spec.offsetValue,
                    spec.offsetUnit,
                    locale,
                  );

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
                            isPast ? "bg-accent-red" : "bg-primary",
                          )}
                        />
                        <span
                          suppressHydrationWarning
                          className="tabular-nums font-medium text-foreground"
                        >
                          {localTrigger.shortDateLabel} · {localTrigger.timeLabel}
                        </span>
                      </div>
                      <span
                        className={cn(
                          "text-[12.5px]",
                          isPast ? "font-medium text-destructive" : "text-muted-foreground",
                        )}
                      >
                        {isPast ? t.reminders.pastAlertWarning : localizedOffset}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </div>

        {/* Notification channels and optional attachment */}
        <div className="space-y-3 border-t border-border pt-4">
          <h3 className="font-sans text-[14px] font-semibold text-foreground">
            {t.reminders.channelsHeading}
          </h3>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              aria-pressed={notifyEmail}
              onClick={() => setNotifyEmail((prev) => !prev)}
              className={cn(
                "flex min-h-14 items-center justify-between gap-2 rounded-[var(--radius)] border px-3.5 py-2.5 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                notifyEmail
                  ? "border-primary bg-muted/70 text-foreground"
                  : "border-border bg-background text-muted-foreground hover:bg-muted/40",
              )}
            >
              <div className="min-w-0">
                <p className="text-[13.5px] font-semibold text-foreground">
                  {t.reminders.channelEmailLabel}
                </p>
                <p className="truncate text-[12px] text-muted-foreground">{emailSublabel}</p>
              </div>
              {notifyEmail ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              ) : (
                <Circle className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              aria-pressed={notifyPush}
              onClick={() => setNotifyPush((prev) => !prev)}
              className={cn(
                "flex min-h-14 items-center justify-between gap-2 rounded-[var(--radius)] border px-3.5 py-2.5 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                notifyPush
                  ? "border-primary bg-muted/70 text-foreground"
                  : "border-border bg-background text-muted-foreground hover:bg-muted/40",
              )}
            >
              <div className="min-w-0">
                <p className="text-[13.5px] font-semibold text-foreground">
                  {t.reminders.channelPushLabel}
                </p>
                <p className="truncate text-[12px] text-muted-foreground">{pushSublabel}</p>
              </div>
              {notifyPush ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              ) : (
                <Circle className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}
            </button>
          </div>

          {mode === "create" ? (
            <div>
              <input
                ref={attachmentInputRef}
                id="sheet-composer-attachment"
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={(event) => setSelectedFilename(event.target.files?.[0]?.name ?? null)}
                className="sr-only"
              />
              {selectedFilename ? (
                <div className="flex min-h-11 items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-border bg-background px-3.5 py-2 text-[13px]">
                  <span className="inline-flex min-w-0 items-center gap-2 font-medium text-foreground">
                    <Paperclip
                      className="h-4 w-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span className="truncate">{selectedFilename}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFilename(null);
                      if (attachmentInputRef.current) {
                        attachmentInputRef.current.value = "";
                      }
                    }}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={t.reminders.clearFile}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => attachmentInputRef.current?.click()}
                  className="flex min-h-11 w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-dashed border-input bg-background px-3.5 py-2.5 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="inline-flex items-center gap-2 text-[13.5px] font-medium text-foreground">
                    <Paperclip className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    <span>{t.reminders.chooseFile}</span>
                  </span>
                  <span className="text-[12px] text-muted-foreground">
                    {t.reminders.optionalLabel}
                  </span>
                </button>
              )}
            </div>
          ) : null}
        </div>

        {error ? (
          <p role="alert" className="text-[14px] font-medium text-destructive">
            {error}
          </p>
        ) : null}
      </div>

      {/* Sticky thumb-zone bottom bar */}
      <div className="grid grid-cols-[auto_1fr] gap-2.5 border-t border-border bg-card px-5 py-3.5 sm:flex sm:items-center sm:justify-end sm:px-6">
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={onCancel}
          className="min-h-11 sm:min-h-9"
        >
          {t.reminders.cancel}
        </Button>
        <Button type="submit" disabled={busy} className="min-h-11 sm:min-h-9">
          {busy
            ? t.reminders.saving
            : mode === "edit"
              ? t.reminders.saveChanges
              : t.reminders.saveReminder}
        </Button>
      </div>
    </form>
  );
}
