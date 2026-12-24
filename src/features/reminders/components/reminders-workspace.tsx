"use client";

import { Paperclip, Plus, Sparkles, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { createReminderAction, loadSampleRemindersAction } from "@/features/reminders/actions";
import { formatAlertOffsetLabel } from "@/features/reminders/lib/alert-schedule";
import type { RemindersPageData, ReminderView } from "@/features/reminders/queries";
import type { AlertOffsetInput, AlertOffsetUnit, ReminderKind } from "@/features/reminders/schemas";
import { formatRelativeCountdown, formatUtcDate } from "@/lib/format";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

import { NotificationCenter } from "./notification-center";
import { ReminderDetailPanel } from "./reminder-detail-panel";

interface RemindersWorkspaceProps {
  data: RemindersPageData;
}

type ReminderFilterTab = "upcoming" | "deadline" | "one_off" | "completed";

const DEADLINE_PRESETS: AlertOffsetInput[] = [
  { offsetValue: 2, offsetUnit: "months" },
  { offsetValue: 1, offsetUnit: "months" },
  { offsetValue: 2, offsetUnit: "weeks" },
  { offsetValue: 1, offsetUnit: "weeks" },
  { offsetValue: 2, offsetUnit: "days" },
];

export function RemindersWorkspace({ data }: RemindersWorkspaceProps) {
  const router = useRouter();
  const { locale, t } = useLocale();
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);

  const [filterTab, setFilterTab] = useState<ReminderFilterTab>("upcoming");
  const [selectedId, setSelectedId] = useState<string | null>(data.reminders[0]?.id ?? null);
  const [composerOpen, setComposerOpen] = useState(false);

  const [kind, setKind] = useState<ReminderKind>("deadline");
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("2027-02-20");
  const [dueTime, setDueTime] = useState("09:00");
  const [notes, setNotes] = useState("");
  const [notifyEmail, setNotifyEmail] = useState(true);
  const [notifyPush, setNotifyPush] = useState(true);
  const [deadlineAlerts, setDeadlineAlerts] = useState<AlertOffsetInput[]>([
    { offsetValue: 2, offsetUnit: "months" },
    { offsetValue: 1, offsetUnit: "months" },
    { offsetValue: 2, offsetUnit: "weeks" },
  ]);
  const [oneOffAlert, setOneOffAlert] = useState<AlertOffsetInput>({
    offsetValue: 2,
    offsetUnit: "days",
  });
  const [customValue, setCustomValue] = useState(3);
  const [customUnit, setCustomUnit] = useState<AlertOffsetUnit>("days");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filteredReminders: ReminderView[] = data.reminders.filter((item) => {
    if (filterTab === "completed") {
      return item.status === "completed";
    }
    if (item.status !== "active") {
      return false;
    }
    if (filterTab === "deadline") {
      return item.kind === "deadline";
    }
    if (filterTab === "one_off") {
      return item.kind === "one_off";
    }
    return true;
  });

  const activeReminder =
    filteredReminders.find((item) => item.id === selectedId) ??
    filteredReminders[0] ??
    data.reminders[0] ??
    null;

  function toggleDeadlinePreset(preset: AlertOffsetInput) {
    const exists = deadlineAlerts.some(
      (item) => item.offsetValue === preset.offsetValue && item.offsetUnit === preset.offsetUnit,
    );
    if (exists) {
      if (deadlineAlerts.length === 1) {
        return;
      }
      setDeadlineAlerts((prev) =>
        prev.filter(
          (item) =>
            !(item.offsetValue === preset.offsetValue && item.offsetUnit === preset.offsetUnit),
        ),
      );
      return;
    }
    if (deadlineAlerts.length >= 6) {
      return;
    }
    setDeadlineAlerts((prev) => [...prev, preset]);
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
  }

  async function handleCreateSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);

    try {
      const formData = new FormData();
      formData.set("title", title);
      formData.set("notes", notes);
      formData.set("kind", kind);
      formData.set("dueDate", dueDate);
      formData.set("dueTime", dueTime);
      formData.set("notifyEmail", String(notifyEmail));
      formData.set("notifyPush", String(notifyPush));
      formData.set(
        "alertsJson",
        JSON.stringify(kind === "deadline" ? deadlineAlerts : [oneOffAlert]),
      );

      const file = attachmentInputRef.current?.files?.[0];
      if (file) {
        formData.set("attachment", file);
      }

      const result = await createReminderAction(formData);
      if (!result.ok) {
        setError(result.error);
        return;
      }

      setTitle("");
      setNotes("");
      if (attachmentInputRef.current) {
        attachmentInputRef.current.value = "";
      }
      setComposerOpen(false);
      setSelectedId(result.data.id);
      toast.success(t.reminders.reminderCreated);
      router.refresh();
    } catch {
      setError(t.reminders.actionError);
    } finally {
      setBusy(false);
    }
  }

  async function handleLoadSamples() {
    setBusy(true);
    try {
      const result = await loadSampleRemindersAction();
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(t.reminders.samplesLoaded);
      router.refresh();
    } catch {
      toast.error(t.reminders.actionError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-[-0.03em] sm:text-3xl">{t.reminders.title}</h1>
          <p className="text-[15px] text-muted-foreground">{t.reminders.subtitle}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={handleLoadSamples}>
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>{t.reminders.loadSamples}</span>
          </Button>
          <Button
            type="button"
            variant={composerOpen ? "outline" : "default"}
            onClick={() => setComposerOpen((prev) => !prev)}
            aria-expanded={composerOpen}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{composerOpen ? t.reminders.closeForm : t.reminders.newReminder}</span>
          </Button>
        </div>
      </div>

      {composerOpen ? (
        <section
          aria-label={t.reminders.createTitle}
          className="rounded-md border border-border bg-card p-5 sm:p-6"
        >
          <form onSubmit={handleCreateSubmit} className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
              <h2 className="text-xl font-semibold tracking-[-0.02em]">
                {t.reminders.createTitle}
              </h2>
              <fieldset
                aria-label={t.reminders.createTitle}
                className="inline-flex rounded-md border border-border bg-muted p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={kind === "deadline"}
                  onClick={() => setKind("deadline")}
                  className={cn(
                    "h-8 rounded-sm px-3 text-[13px] font-medium transition-colors duration-150",
                    kind === "deadline"
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t.reminders.deadlineMode}
                </button>
                <button
                  type="button"
                  aria-pressed={kind === "one_off"}
                  onClick={() => setKind("one_off")}
                  className={cn(
                    "h-8 rounded-sm px-3 text-[13px] font-medium transition-colors duration-150",
                    kind === "one_off"
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t.reminders.oneOffMode}
                </button>
              </fieldset>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
              <div className="space-y-1 sm:col-span-6">
                <label htmlFor="reminder-title" className="text-[13px] font-medium">
                  {t.reminders.titleLabel}
                </label>
                <input
                  id="reminder-title"
                  type="text"
                  required
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder={
                    kind === "deadline"
                      ? t.reminders.titlePlaceholderDeadline
                      : t.reminders.titlePlaceholderOneOff
                  }
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-[15px]"
                />
              </div>

              <div className="space-y-1 sm:col-span-4">
                <label htmlFor="reminder-due-date" className="text-[13px] font-medium">
                  {t.reminders.dueDateLabel}
                </label>
                <input
                  id="reminder-due-date"
                  type="date"
                  required
                  value={dueDate}
                  onChange={(event) => setDueDate(event.target.value)}
                  className="tabular-nums h-10 w-full rounded-md border border-input bg-background px-3 text-[15px]"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <label htmlFor="reminder-due-time" className="text-[13px] font-medium">
                  {t.reminders.dueTimeLabel}
                </label>
                <input
                  id="reminder-due-time"
                  type="time"
                  required
                  value={dueTime}
                  onChange={(event) => setDueTime(event.target.value)}
                  className="tabular-nums h-10 w-full rounded-md border border-input bg-background px-3 text-[15px]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="reminder-notes" className="text-[13px] font-medium">
                {t.reminders.notesLabel}
              </label>
              <textarea
                id="reminder-notes"
                rows={2}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder={t.reminders.notesPlaceholder}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-[15px]"
              />
            </div>

            {kind === "deadline" ? (
              <div className="space-y-3 rounded-md border border-border bg-background/70 p-4">
                <p className="text-[13px] font-medium text-foreground">
                  {t.reminders.advanceAlerts} ({deadlineAlerts.length}/6{" "}
                  {t.reminders.selectedSuffix})
                </p>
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
                        onClick={() => toggleDeadlinePreset(preset)}
                        className={cn(
                          "h-8 rounded-md border px-3 text-[13px] font-medium transition-colors duration-150",
                          active
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-input bg-background text-foreground hover:bg-muted",
                        )}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <label htmlFor="custom-alert-value" className="text-[13px] text-muted-foreground">
                    {t.reminders.customAlert}
                  </label>
                  <input
                    id="custom-alert-value"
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
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  {deadlineAlerts.map((alert) => {
                    const label = formatAlertOffsetLabel(
                      alert.offsetValue,
                      alert.offsetUnit,
                      locale,
                    );
                    return (
                      <span
                        key={label}
                        className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-[13px] font-medium"
                      >
                        <span>{label}</span>
                        {deadlineAlerts.length > 1 ? (
                          <button
                            type="button"
                            aria-label={`${t.reminders.removeAttachment} ${label}`}
                            onClick={() => toggleDeadlinePreset(alert)}
                            className="text-muted-foreground hover:text-destructive"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        ) : null}
                      </span>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-background/70 p-4">
                <label htmlFor="oneoff-alert-value" className="text-[13px] font-medium">
                  {t.reminders.singleAlertTiming}
                </label>
                <input
                  id="oneoff-alert-value"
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

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-5 text-[14px]">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={notifyEmail}
                    onChange={(event) => setNotifyEmail(event.target.checked)}
                    className="h-4 w-4 accent-primary"
                  />
                  <span>{t.reminders.emailAlert}</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={notifyPush}
                    onChange={(event) => setNotifyPush(event.target.checked)}
                    className="h-4 w-4 accent-primary"
                  />
                  <span>{t.reminders.pushAlert}</span>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label
                  htmlFor="composer-attachment"
                  className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] font-medium text-foreground underline underline-offset-4 hover:text-accent-red"
                >
                  <Paperclip className="h-4 w-4" aria-hidden="true" />
                  <span>{t.reminders.attachSlip}</span>
                </label>
                <input
                  ref={attachmentInputRef}
                  id="composer-attachment"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  className="text-[13px] text-muted-foreground"
                />
              </div>
            </div>

            {error ? (
              <p role="alert" className="text-[14px] font-medium text-destructive">
                {error}
              </p>
            ) : null}

            <div className="flex justify-end">
              <Button type="submit" disabled={busy}>
                {busy ? t.reminders.saving : t.reminders.saveReminder}
              </Button>
            </div>
          </form>
        </section>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <fieldset
          aria-label={t.reminders.title}
          className="inline-flex flex-wrap rounded-md border border-border bg-muted p-0.5"
        >
          {(
            [
              { id: "upcoming", label: t.reminders.tabUpcoming },
              { id: "deadline", label: t.reminders.tabDeadlines },
              { id: "one_off", label: t.reminders.tabOneOff },
              { id: "completed", label: t.reminders.tabCompleted },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={filterTab === tab.id}
              onClick={() => setFilterTab(tab.id)}
              className={cn(
                "h-8 rounded-sm px-3 text-[13px] font-medium transition-colors duration-150",
                filterTab === tab.id
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
            </button>
          ))}
        </fieldset>

        <span className="tabular-nums text-[13px] text-muted-foreground">
          {filteredReminders.length}{" "}
          {filteredReminders.length === 1
            ? t.reminders.reminderSingular
            : t.reminders.reminderPlural}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section
          aria-label={t.reminders.title}
          className="min-w-0 rounded-md border border-border bg-card lg:col-span-5"
        >
          {filteredReminders.length === 0 ? (
            <div className="p-8 text-center text-[15px] text-muted-foreground">
              {t.reminders.emptyList}
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {filteredReminders.map((item) => {
                const isSelected = activeReminder?.id === item.id;
                const countdown = formatRelativeCountdown(new Date(item.dueAt), undefined, locale);

                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      aria-pressed={isSelected}
                      className={cn(
                        "relative flex w-full flex-col gap-1.5 px-4 py-3.5 text-left transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        isSelected && "bg-muted/80",
                      )}
                    >
                      {isSelected ? (
                        <span
                          aria-hidden="true"
                          className="absolute inset-y-2 left-0 w-[3px] rounded-r bg-accent-red"
                        />
                      ) : null}

                      <div className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0 truncate text-[15px] font-semibold text-foreground">
                          {item.title}
                        </span>
                        <span
                          className={cn(
                            "tabular-nums shrink-0 text-[13px] font-medium",
                            item.status === "completed"
                              ? "text-muted-foreground"
                              : "text-accent-red",
                          )}
                        >
                          {item.status === "completed" ? t.reminders.doneLabel : countdown}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-muted-foreground tabular-nums">
                        <span>
                          {formatUtcDate(item.dueAt, locale)} · {item.alerts.length}{" "}
                          {item.alerts.length === 1
                            ? t.reminders.alertSingular
                            : t.reminders.alertPlural}
                        </span>
                        {item.attachments.length > 0 ? (
                          <span className="inline-flex items-center gap-1 text-foreground">
                            <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {item.attachments.length} {t.reminders.fileUnit}
                            </span>
                          </span>
                        ) : null}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <div className="min-w-0 lg:col-span-7">
          <ReminderDetailPanel reminder={activeReminder} />
        </div>
      </div>

      <NotificationCenter
        logs={data.notificationLogs}
        pushSubscriptionCount={data.pushSubscriptionCount}
        capabilities={data.deliveryCapabilities}
      />
    </div>
  );
}
