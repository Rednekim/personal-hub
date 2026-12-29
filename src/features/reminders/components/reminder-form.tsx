"use client";

import { Bell, BellRing } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { FormError, FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { useSheetGuard } from "@/components/ui/sheet";
import { TimePicker } from "@/components/ui/time-picker";
import { createReminderAction, updateReminderAction } from "@/features/reminders/actions";
import type { ReminderKind } from "@/features/reminders/constants";
import {
  AT_DUE_TIME_ALERT,
  type CustomAlertDraft,
  resolveDefaultAlerts,
  withPendingCustomAlert,
} from "@/features/reminders/lib/alert-schedule";
import type { ReminderView } from "@/features/reminders/queries";
import type { AlertOffsetInput } from "@/features/reminders/schemas";
import {
  formatTimeParts,
  getLocalIsoDateMonthOffset,
  getLocalIsoDateOffset,
  localDateTimeToUtcParts,
  toLocalIsoDate,
} from "@/lib/date";
import { useLocale } from "@/lib/i18n/context";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";

import { AlertSchedulePicker, isOneOffPreset } from "./alert-schedule-picker";
import { ReminderChannelsSection } from "./reminder-channels-section";
import {
  type ReminderDraftPreset,
  ReminderQuickTemplates,
  type ReminderTemplateId,
} from "./reminder-quick-templates";

const REMINDER_TIME_PRESETS = ["08:00", "09:00", "12:00", "18:00"] as const;

/** Offsets a new deadline starts from, before the already passed ones are left out. */
const DEADLINE_DEFAULTS: AlertOffsetInput[] = [
  { offsetValue: 1, offsetUnit: "months" },
  { offsetValue: 1, offsetUnit: "weeks" },
  { offsetValue: 2, offsetUnit: "days" },
];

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
  const { t } = useLocale();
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

  const storedAlerts: AlertOffsetInput[] = (initialReminder?.alerts ?? []).map((alert) => ({
    offsetValue: alert.offsetValue,
    offsetUnit: alert.offsetUnit,
  }));
  const storedDeadlineAlerts =
    initialReminder?.kind === "deadline" && storedAlerts.length > 0 ? storedAlerts : null;
  const storedOneOffAlert = initialReminder?.kind === "one_off" ? (storedAlerts[0] ?? null) : null;

  // Until the user picks alerts, they follow the date, the time and the mode. The candidates are
  // what that default is built from, and a template replaces them.
  const [deadlineCandidates, setDeadlineCandidates] = useState(
    initialDraft?.kind === "deadline" && initialDraft.alerts?.length
      ? initialDraft.alerts
      : DEADLINE_DEFAULTS,
  );
  const [oneOffCandidate, setOneOffCandidate] = useState(
    (initialDraft?.kind === "one_off" && initialDraft.alerts?.[0]) || AT_DUE_TIME_ALERT,
  );
  const [chosenDeadlineAlerts, setDeadlineAlerts] = useState(storedDeadlineAlerts);
  const [chosenOneOffAlert, setOneOffAlert] = useState(storedOneOffAlert);
  // The open custom rows. A one-off reminder's row replaces its preset.
  const [deadlineCustom, setDeadlineCustom] = useState<CustomAlertDraft | null>(null);
  const [oneOffCustom, setOneOffCustom] = useState<CustomAlertDraft | null>(() =>
    storedOneOffAlert && !isOneOffPreset(storedOneOffAlert)
      ? { text: String(storedOneOffAlert.offsetValue), unit: storedOneOffAlert.offsetUnit }
      : null,
  );
  const [openedAtMs] = useState(() => Date.now());
  const nowMs = useNow(openedAtMs, () => {});
  const [selectedFilename, setSelectedFilename] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (mode === "create") {
      titleInputRef.current?.focus();
    }
  }, [mode]);

  const utcDue = localDateTimeToUtcParts(dueDate, dueTime);
  const dueAt = new Date(`${utcDue.dueDate}T${utcDue.dueTime}:00.000Z`);

  /** The alerts for the current mode: the user's choice, or else the default as of `atMs`. */
  function deadlineAlertsAt(atMs: number) {
    return chosenDeadlineAlerts ?? resolveDefaultAlerts(deadlineCandidates, dueAt, atMs);
  }
  function oneOffAlertAt(atMs: number) {
    return (
      chosenOneOffAlert ??
      resolveDefaultAlerts([oneOffCandidate], dueAt, atMs)[0] ??
      AT_DUE_TIME_ALERT
    );
  }

  /** What saving at `atMs` sends, including a custom value that was typed but not added. */
  function alertsAt(atMs: number) {
    if (kind === "deadline") {
      return withPendingCustomAlert(deadlineAlertsAt(atMs), deadlineCustom);
    }
    // An emptied custom field leaves no alert, and the field is required.
    return oneOffCustom ? withPendingCustomAlert([], oneOffCustom) : [oneOffAlertAt(atMs)];
  }

  // Only what the user entered or picked. Default alerts move with the clock and must not count.
  const inputSnapshot = JSON.stringify([
    kind,
    title,
    notes,
    dueDate,
    dueTime,
    notifyEmail,
    notifyPush,
    deadlineCandidates,
    oneOffCandidate,
    chosenDeadlineAlerts,
    chosenOneOffAlert,
    deadlineCustom,
    oneOffCustom,
    selectedFilename,
  ]);
  const [initialSnapshot] = useState(inputSnapshot);
  const requestClose = useSheetGuard(inputSnapshot !== initialSnapshot);

  function applyTemplatePreset(preset: ReminderDraftPreset) {
    setActiveTemplateId(preset.templateId ?? null);
    setTitlePlaceholder(preset.titlePlaceholder ?? null);
    setKind(preset.kind);
    setDueDate(preset.dueDate);
    setDueTime(preset.dueTime);
    if (preset.kind === "deadline" && preset.alerts.length > 0) {
      setDeadlineCandidates(preset.alerts);
      setDeadlineAlerts(null);
      setDeadlineCustom(null);
    } else if (preset.alerts[0]) {
      setOneOffCandidate(preset.alerts[0]);
      setOneOffAlert(null);
      setOneOffCustom(null);
    }
    titleInputRef.current?.focus();
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);

    // Read the clock again, so a default that has just passed is not sent.
    const alerts = alertsAt(Date.now());
    const formData = new FormData();
    if (mode === "edit" && initialReminder) {
      formData.set("id", initialReminder.id);
    }
    formData.set("title", title);
    formData.set("notes", notes);
    formData.set("kind", kind);
    formData.set("dueDate", utcDue.dueDate);
    formData.set("dueTime", utcDue.dueTime);
    formData.set("notifyEmail", String(notifyEmail));
    formData.set("notifyPush", String(notifyPush));
    formData.set("alertsJson", JSON.stringify(alerts));
    formData.set("timeZone", Intl.DateTimeFormat().resolvedOptions().timeZone);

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
      const message = t.reminders.saveReminderError;
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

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
          <FormField id="sheet-reminder-title" label={t.reminders.titleLabel}>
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
          </FormField>

          <div className="grid grid-cols-2 gap-3">
            <FormField id="sheet-reminder-date" label={t.reminders.dueDateLabel}>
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
            </FormField>

            <FormField id="sheet-reminder-time" label={t.reminders.dueTimeLocalLabel}>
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
            </FormField>
          </div>

          <FormField id="sheet-reminder-notes" label={t.reminders.notesLabel}>
            <Textarea
              id="sheet-reminder-notes"
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder={t.reminders.notesPlaceholder}
            />
          </FormField>
        </div>

        <AlertSchedulePicker
          kind={kind}
          dueAt={dueAt}
          nowMs={nowMs}
          storedAlerts={initialReminder?.alerts}
          alerts={alertsAt(nowMs)}
          deadlineAlerts={deadlineAlertsAt(nowMs)}
          oneOffAlert={oneOffAlertAt(nowMs)}
          deadlineCustom={deadlineCustom}
          oneOffCustom={oneOffCustom}
          onDeadlineAlertsChange={setDeadlineAlerts}
          onOneOffAlertChange={setOneOffAlert}
          onDeadlineCustomChange={setDeadlineCustom}
          onOneOffCustomChange={setOneOffCustom}
          onManualEdit={() => setActiveTemplateId(null)}
        />

        <ReminderChannelsSection
          mode={mode}
          notifyEmail={notifyEmail}
          notifyPush={notifyPush}
          onToggleEmail={() => setNotifyEmail((prev) => !prev)}
          onTogglePush={() => setNotifyPush((prev) => !prev)}
          deliveryCapabilities={deliveryCapabilities}
          pushSubscriptionCount={pushSubscriptionCount}
          attachmentInputRef={attachmentInputRef}
          selectedFilename={selectedFilename}
          onSelectedFilenameChange={setSelectedFilename}
          onFileError={setError}
        />

        <FormError message={error} />
      </div>

      {/* Sticky thumb-zone bottom bar */}
      <div className="grid grid-cols-[auto_1fr] gap-2.5 border-t border-border bg-card px-5 py-3.5 sm:flex sm:items-center sm:justify-end sm:px-6">
        <Button
          type="button"
          variant="outline"
          touch
          disabled={busy}
          onClick={() => requestClose(onCancel)}
        >
          {t.reminders.cancel}
        </Button>
        <Button type="submit" touch disabled={busy}>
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
