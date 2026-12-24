"use client";

import { Paperclip, Plus, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { createReminderAction, updateReminderAction } from "@/features/reminders/actions";
import { formatAlertOffsetLabel } from "@/features/reminders/lib/alert-schedule";
import type { ReminderView } from "@/features/reminders/queries";
import type { AlertOffsetInput, AlertOffsetUnit, ReminderKind } from "@/features/reminders/schemas";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

const DEADLINE_PRESETS: AlertOffsetInput[] = [
  { offsetValue: 2, offsetUnit: "months" },
  { offsetValue: 1, offsetUnit: "months" },
  { offsetValue: 2, offsetUnit: "weeks" },
  { offsetValue: 1, offsetUnit: "weeks" },
  { offsetValue: 2, offsetUnit: "days" },
];

function isPreset(alert: AlertOffsetInput): boolean {
  return DEADLINE_PRESETS.some(
    (preset) => preset.offsetValue === alert.offsetValue && preset.offsetUnit === alert.offsetUnit,
  );
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** Formats a local Date into YYYY-MM-DD for <input type="date">. */
export function toLocalDateInput(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** Formats a local Date into HH:MM for <input type="time">. */
function toLocalTimeInput(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/** Converts local date + time strings into UTC date + time strings for server persistence. */
export function localDateTimeToUtcParts(
  localDate: string,
  localTime: string,
): { dueDate: string; dueTime: string } {
  const [year, month, day] = localDate.split("-").map(Number);
  const [hours, minutes] = localTime.split(":").map(Number);
  if (!year || !month || !day || Number.isNaN(hours) || Number.isNaN(minutes)) {
    return { dueDate: localDate, dueTime: localTime || "09:00" };
  }
  const local = new Date(year, month - 1, day, hours, minutes, 0, 0);
  if (Number.isNaN(local.getTime())) {
    return { dueDate: localDate, dueTime: localTime || "09:00" };
  }
  return {
    dueDate: `${local.getUTCFullYear()}-${pad2(local.getUTCMonth() + 1)}-${pad2(local.getUTCDate())}`,
    dueTime: `${pad2(local.getUTCHours())}:${pad2(local.getUTCMinutes())}`,
  };
}

function getDefaultDueDate(offsetDays: number): string {
  const target = new Date();
  target.setDate(target.getDate() + offsetDays);
  return toLocalDateInput(target);
}

interface ReminderFormProps {
  mode: "create" | "edit";
  initialReminder?: ReminderView | null;
  initialDraft?: { title?: string; dueDate?: string; kind?: ReminderKind };
  onSuccess: (reminderId: string) => void;
  onCancel: () => void;
}

/** Shared create and edit reminder form rendered inside the Reminders slide-over sheet. */
export function ReminderForm({
  mode,
  initialReminder,
  initialDraft,
  onSuccess,
  onCancel,
}: ReminderFormProps) {
  const { locale, t } = useLocale();
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);

  const initialDueObj = initialReminder ? new Date(initialReminder.dueAt) : null;
  const initialKind: ReminderKind = initialReminder?.kind ?? initialDraft?.kind ?? "one_off";

  const [kind, setKind] = useState<ReminderKind>(initialKind);
  const [title, setTitle] = useState(initialReminder?.title ?? initialDraft?.title ?? "");
  const [dueDate, setDueDate] = useState(
    initialDueObj
      ? toLocalDateInput(initialDueObj)
      : (initialDraft?.dueDate ?? getDefaultDueDate(initialKind === "one_off" ? 1 : 7)),
  );
  const [dueTime, setDueTime] = useState(initialDueObj ? toLocalTimeInput(initialDueObj) : "09:00");
  const [notes, setNotes] = useState(initialReminder?.notes ?? "");
  const [notifyEmail, setNotifyEmail] = useState(initialReminder?.notifyEmail ?? true);
  const [notifyPush, setNotifyPush] = useState(initialReminder?.notifyPush ?? true);

  const initialDeadlineAlerts: AlertOffsetInput[] =
    initialReminder && initialReminder.kind === "deadline" && initialReminder.alerts.length > 0
      ? initialReminder.alerts.map((a) => ({
          offsetValue: a.offsetValue,
          offsetUnit: a.offsetUnit as AlertOffsetUnit,
        }))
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
      : { offsetValue: 1, offsetUnit: "days" };

  const [deadlineAlerts, setDeadlineAlerts] = useState<AlertOffsetInput[]>(initialDeadlineAlerts);
  const [oneOffAlert, setOneOffAlert] = useState<AlertOffsetInput>(initialOneOffAlert);
  const [customOpen, setCustomOpen] = useState(false);
  const [customValue, setCustomValue] = useState(3);
  const [customUnit, setCustomUnit] = useState<AlertOffsetUnit>("days");
  const [selectedFilename, setSelectedFilename] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const customDeadlineAlerts = deadlineAlerts.filter((alert) => !isPreset(alert));

  function toggleDeadlineAlert(target: AlertOffsetInput) {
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
    if (deadlineAlerts.length >= 6 || customValue < 1) {
      return;
    }
    const exists = deadlineAlerts.some(
      (item) => item.offsetValue === customValue && item.offsetUnit === customUnit,
    );
    if (!exists) {
      setDeadlineAlerts((prev) => [...prev, { offsetValue: customValue, offsetUnit: customUnit }]);
    }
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
    formData.set(
      "alertsJson",
      JSON.stringify(kind === "deadline" ? deadlineAlerts : [oneOffAlert]),
    );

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

  return (
    <form onSubmit={handleSubmit} className="flex flex-1 flex-col gap-5 overflow-y-auto p-5 sm:p-6">
      <fieldset
        aria-label={mode === "edit" ? t.reminders.editTitle : t.reminders.createTitle}
        className="grid grid-cols-2 rounded-full border border-border bg-muted p-0.5"
      >
        <button
          type="button"
          aria-pressed={kind === "one_off"}
          onClick={() => setKind("one_off")}
          className={cn(
            "min-h-[38px] rounded-full px-3 text-[13px] font-medium transition-colors duration-150",
            kind === "one_off"
              ? "bg-primary text-primary-foreground shadow-xs"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {t.reminders.oneOffMode}
        </button>
        <button
          type="button"
          aria-pressed={kind === "deadline"}
          onClick={() => setKind("deadline")}
          className={cn(
            "min-h-[38px] rounded-full px-3 text-[13px] font-medium transition-colors duration-150",
            kind === "deadline"
              ? "bg-primary text-primary-foreground shadow-xs"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {t.reminders.deadlineMode}
        </button>
      </fieldset>

      <div className="space-y-1.5">
        <label htmlFor="sheet-reminder-title" className="text-[13px] font-medium">
          {t.reminders.titleLabel}
        </label>
        <input
          id="sheet-reminder-title"
          type="text"
          required
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder={
            kind === "deadline"
              ? t.reminders.titlePlaceholderDeadline
              : t.reminders.titlePlaceholderOneOff
          }
          className="h-10 w-full rounded-md border border-input bg-background px-3 text-[15px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <label htmlFor="sheet-reminder-date" className="text-[13px] font-medium">
            {t.reminders.dueDateLabel}
          </label>
          <input
            id="sheet-reminder-date"
            type="date"
            required
            value={dueDate}
            onChange={(event) => setDueDate(event.target.value)}
            className="tabular-nums h-10 w-full rounded-md border border-input bg-background px-3 text-[15px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="sheet-reminder-time" className="text-[13px] font-medium">
            {t.reminders.dueTimeLocalLabel}
          </label>
          <input
            id="sheet-reminder-time"
            type="time"
            required
            value={dueTime}
            onChange={(event) => setDueTime(event.target.value)}
            className="tabular-nums h-10 w-full rounded-md border border-input bg-background px-3 text-[15px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="sheet-reminder-notes" className="text-[13px] font-medium">
          {t.reminders.notesLabel}
        </label>
        <textarea
          id="sheet-reminder-notes"
          rows={3}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          placeholder={t.reminders.notesPlaceholder}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-[15px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>

      {kind === "deadline" ? (
        <div className="space-y-3 rounded-md border border-border bg-background/70 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-medium text-foreground">
              {t.reminders.advanceAlerts} ({deadlineAlerts.length}/6)
            </span>
            {!customOpen && deadlineAlerts.length < 6 ? (
              <button
                type="button"
                onClick={() => setCustomOpen(true)}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-muted-foreground hover:text-foreground"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.reminders.addCustomAlertToggle}</span>
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-2">
            {DEADLINE_PRESETS.map((preset) => {
              const label = formatAlertOffsetLabel(preset.offsetValue, preset.offsetUnit, locale);
              const active = deadlineAlerts.some(
                (item) =>
                  item.offsetValue === preset.offsetValue && item.offsetUnit === preset.offsetUnit,
              );
              return (
                <button
                  key={label}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleDeadlineAlert(preset)}
                  className={cn(
                    "min-h-[36px] rounded-full border px-3.5 text-[13px] font-medium transition-colors duration-150",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-input bg-background text-foreground hover:bg-muted",
                  )}
                >
                  {label}
                </button>
              );
            })}

            {customDeadlineAlerts.map((alert) => {
              const label = formatAlertOffsetLabel(alert.offsetValue, alert.offsetUnit, locale);
              return (
                <span
                  key={label}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-primary bg-primary px-3.5 text-[13px] font-medium text-primary-foreground"
                >
                  <span>{label}</span>
                  {deadlineAlerts.length > 1 ? (
                    <button
                      type="button"
                      aria-label={`${t.reminders.removeAttachment} ${label}`}
                      onClick={() => toggleDeadlineAlert(alert)}
                      className="text-primary-foreground/80 hover:text-primary-foreground"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  ) : null}
                </span>
              );
            })}
          </div>

          {customOpen ? (
            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
              <input
                aria-label={t.reminders.customAlert}
                type="number"
                min={1}
                max={24}
                value={customValue}
                onChange={(event) => setCustomValue(Number(event.target.value) || 1)}
                className="tabular-nums h-9 w-20 rounded-md border border-input bg-background px-2.5 text-[14px]"
              />
              <select
                aria-label={t.reminders.customAlert}
                value={customUnit}
                onChange={(event) => setCustomUnit(event.target.value as AlertOffsetUnit)}
                className="h-9 rounded-md border border-input bg-background px-2.5 text-[14px]"
              >
                <option value="months">{t.reminders.unitMonthsBefore}</option>
                <option value="weeks">{t.reminders.unitWeeksBefore}</option>
                <option value="days">{t.reminders.unitDaysBefore}</option>
                <option value="hours">{t.reminders.unitHoursBefore}</option>
              </select>
              <Button type="button" variant="outline" size="sm" onClick={handleAddCustomAlert}>
                {t.reminders.addAlert}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setCustomOpen(false)}>
                {t.reminders.cancel}
              </Button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2.5 rounded-md border border-border bg-background/70 p-4">
          <label htmlFor="sheet-oneoff-value" className="text-[13px] font-medium">
            {t.reminders.singleAlertTiming}
          </label>
          <input
            id="sheet-oneoff-value"
            type="number"
            min={1}
            max={24}
            value={oneOffAlert.offsetValue}
            onChange={(event) =>
              setOneOffAlert((prev) => ({
                ...prev,
                offsetValue: Number(event.target.value) || 1,
              }))
            }
            className="tabular-nums h-9 w-20 rounded-md border border-input bg-background px-2.5 text-[14px]"
          />
          <select
            aria-label={t.reminders.singleAlertTiming}
            value={oneOffAlert.offsetUnit}
            onChange={(event) =>
              setOneOffAlert((prev) => ({
                ...prev,
                offsetUnit: event.target.value as AlertOffsetUnit,
              }))
            }
            className="h-9 rounded-md border border-input bg-background px-2.5 text-[14px]"
          >
            <option value="hours">{t.reminders.unitHoursBefore}</option>
            <option value="days">{t.reminders.unitDaysBefore}</option>
            <option value="weeks">{t.reminders.unitWeeksBefore}</option>
            <option value="months">{t.reminders.unitMonthsBefore}</option>
          </select>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-5 text-[14px]">
        <label className="inline-flex min-h-[36px] items-center gap-2">
          <input
            type="checkbox"
            checked={notifyEmail}
            onChange={(event) => setNotifyEmail(event.target.checked)}
            className="h-4 w-4 accent-primary"
          />
          <span>{t.reminders.emailAlert}</span>
        </label>
        <label className="inline-flex min-h-[36px] items-center gap-2">
          <input
            type="checkbox"
            checked={notifyPush}
            onChange={(event) => setNotifyPush(event.target.checked)}
            className="h-4 w-4 accent-primary"
          />
          <span>{t.reminders.pushAlert}</span>
        </label>
      </div>

      {mode === "create" ? (
        <div className="space-y-2">
          <input
            ref={attachmentInputRef}
            id="sheet-composer-attachment"
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={(event) => setSelectedFilename(event.target.files?.[0]?.name ?? null)}
            className="sr-only"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => attachmentInputRef.current?.click()}
            >
              <Paperclip className="h-4 w-4" aria-hidden="true" />
              <span>{t.reminders.chooseFile}</span>
            </Button>
            {selectedFilename ? (
              <span className="inline-flex min-w-0 items-center gap-1.5 text-[13px] text-foreground">
                <span className="max-w-[220px] truncate">{selectedFilename}</span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFilename(null);
                    if (attachmentInputRef.current) {
                      attachmentInputRef.current.value = "";
                    }
                  }}
                  className="text-muted-foreground hover:text-destructive"
                  aria-label={t.reminders.clearFile}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-[14px] font-medium text-destructive">
          {error}
        </p>
      ) : null}

      <div className="mt-auto flex items-center justify-end gap-2 border-t border-border pt-4">
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
          {t.reminders.cancel}
        </Button>
        <Button type="submit" disabled={busy}>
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
