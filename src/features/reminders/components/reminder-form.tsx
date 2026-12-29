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
import { cn } from "@/lib/utils";

import { AlertSchedulePicker, isOneOffPreset } from "./alert-schedule-picker";
import { ReminderChannelsSection } from "./reminder-channels-section";
import {
  type ReminderDraftPreset,
  ReminderQuickTemplates,
  type ReminderTemplateId,
} from "./reminder-quick-templates";

const REMINDER_TIME_PRESETS = ["08:00", "09:00", "12:00", "18:00"] as const;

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

  const initialDeadlineAlerts: AlertOffsetInput[] =
    initialReminder && initialReminder.kind === "deadline" && initialReminder.alerts.length > 0
      ? initialReminder.alerts.map((a) => ({
          offsetValue: a.offsetValue,
          offsetUnit: a.offsetUnit,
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
          offsetUnit: initialReminder.alerts[0].offsetUnit,
        }
      : initialDraft?.kind === "one_off" && initialDraft.alerts?.[0]
        ? initialDraft.alerts[0]
        : { offsetValue: 1, offsetUnit: "days" };

  const [deadlineAlerts, setDeadlineAlerts] = useState<AlertOffsetInput[]>(initialDeadlineAlerts);
  const [oneOffAlert, setOneOffAlert] = useState<AlertOffsetInput>(initialOneOffAlert);
  const [oneOffCustomOpen, setOneOffCustomOpen] = useState(
    () => !isOneOffPreset(initialOneOffAlert),
  );
  const [selectedFilename, setSelectedFilename] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (mode === "create") {
      titleInputRef.current?.focus();
    }
  }, [mode]);

  const activeAlerts = kind === "deadline" ? deadlineAlerts : [oneOffAlert];
  const inputSnapshot = JSON.stringify([
    kind,
    title,
    notes,
    dueDate,
    dueTime,
    notifyEmail,
    notifyPush,
    activeAlerts,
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
      setDeadlineAlerts(preset.alerts);
    } else if (preset.alerts[0]) {
      setOneOffAlert(preset.alerts[0]);
      setOneOffCustomOpen(!isOneOffPreset(preset.alerts[0]));
    }
    titleInputRef.current?.focus();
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
          dueDate={dueDate}
          dueTime={dueTime}
          deadlineAlerts={deadlineAlerts}
          oneOffAlert={oneOffAlert}
          oneOffCustomOpen={oneOffCustomOpen}
          onDeadlineAlertsChange={setDeadlineAlerts}
          onOneOffAlertChange={setOneOffAlert}
          onOneOffCustomOpenChange={setOneOffCustomOpen}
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
