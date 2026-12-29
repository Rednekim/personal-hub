"use client";

import { Bell, CheckCircle2, MoreHorizontal, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ConfirmDeleteBanner } from "@/components/ui/confirm-delete-banner";
import { FormError } from "@/components/ui/form-field";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  deleteReminderAction,
  sendTestNotificationAction,
  toggleReminderStatusAction,
} from "@/features/reminders/actions";
import { formatAlertOffsetLabel } from "@/features/reminders/lib/alert-schedule";
import { getCountdownToneClass } from "@/features/reminders/lib/countdown";
import type { ReminderView } from "@/features/reminders/queries";
import { formatLocalDateTime, formatRelativeCountdown } from "@/lib/format";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

import { ReminderAttachments } from "./reminder-attachments";

interface ReminderDetailPanelProps {
  reminder: ReminderView;
  onEdit: () => void;
  onDeleted: () => void;
  onStatusChanged?: (reminder: ReminderView, nextStatus: "active" | "completed") => void;
}

/** Detail body rendered inside the Reminders slide-over sheet. */
export function ReminderDetailPanel({
  reminder,
  onEdit,
  onDeleted,
  onStatusChanged,
}: ReminderDetailPanelProps) {
  const { locale, t } = useLocale();
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nowMs] = useState(() => Date.now());
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const openingConfirmRef = useRef(false);

  async function handleToggleStatus() {
    if (busy) {
      return;
    }
    setError(null);
    setStatusMessage(null);
    setBusy(true);
    try {
      const nextStatus = reminder.status === "completed" ? "active" : "completed";
      const result = await toggleReminderStatusAction({ id: reminder.id, status: nextStatus });

      if (!result.ok) {
        setError(result.error);
        toast.error(result.error);
        return;
      }
      onStatusChanged?.(reminder, nextStatus);
    } catch {
      const message = t.reminders.updateStatusError;
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteReminder() {
    setError(null);
    setBusy(true);
    try {
      const result = await deleteReminderAction({ id: reminder.id });

      if (!result.ok) {
        setError(result.error);
        toast.error(result.error);
        return;
      }
      setConfirmingDelete(false);
      toast.success(t.reminders.toastDeleted);
      onDeleted();
    } catch {
      const message = t.reminders.deleteReminderError;
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSendTestAlert() {
    setMenuOpen(false);
    setError(null);
    setStatusMessage(null);
    setBusy(true);

    try {
      const result = await sendTestNotificationAction({ reminderId: reminder.id });

      if (!result.ok) {
        setError(result.error);
        toast.error(result.error);
        return;
      }

      if (result.data.emailCount + result.data.pushCount === 0) {
        setError(t.reminders.testAlertFailed);
        toast.error(t.reminders.testAlertFailed);
        return;
      }

      if (
        typeof window !== "undefined" &&
        "Notification" in window &&
        Notification.permission === "granted"
      ) {
        try {
          if ("serviceWorker" in navigator) {
            const registration = await navigator.serviceWorker.ready;
            const localDue = formatLocalDateTime(reminder.dueAt, locale);
            await registration.showNotification(`PersonalHub: ${reminder.title}`, {
              body: `${t.reminders.duePrefix} ${localDue.dateLabel} · ${localDue.timeLabel}`,
              icon: "/icons/icon-192.png",
              data: { url: "/reminders" },
            });
          } else {
            const localDue = formatLocalDateTime(reminder.dueAt, locale);
            const fallbackNotification = new Notification(`PersonalHub: ${reminder.title}`, {
              body: `${t.reminders.duePrefix} ${localDue.dateLabel} · ${localDue.timeLabel}`,
            });
            void fallbackNotification;
          }
        } catch {
          // Notification display fallback is already recorded in the in-app delivery log.
        }
      }

      const message = `${t.reminders.testAlertRecorded} (${result.data.emailCount} email, ${result.data.pushCount} push).`;
      setStatusMessage(message);
      toast.success(message);
    } catch {
      setError(t.reminders.toastTestAlertError);
      toast.error(t.reminders.toastTestAlertError);
    } finally {
      setBusy(false);
    }
  }

  const dueDateObj = new Date(reminder.dueAt);
  const localDue = formatLocalDateTime(dueDateObj, locale);
  const countdown = formatRelativeCountdown(dueDateObj, new Date(nowMs), locale);

  return (
    <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5 sm:p-6">
      <div className="space-y-3 border-b border-border pb-4">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold tracking-[-0.02em] text-foreground">
            {reminder.title}
          </h2>
          <p className="tabular-nums text-[14px] text-muted-foreground">
            {reminder.kind === "deadline" ? t.reminders.kindDeadline : t.reminders.kindOneOff} ·{" "}
            {t.reminders.duePrefix}{" "}
            <span className="font-medium text-foreground">
              {localDue.dateLabel} · {localDue.timeLabel}
            </span>{" "}
            ·{" "}
            <span className={getCountdownToneClass(reminder.dueAt, reminder.status, nowMs)}>
              {reminder.status === "completed" ? t.reminders.completedStatus : countdown}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="default"
            size="sm"
            touch
            // Not `disabled`: that would drop keyboard focus from the button.
            aria-disabled={busy}
            onClick={handleToggleStatus}
            className="aria-disabled:opacity-50"
          >
            {reminder.status === "completed" ? (
              <>
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>{t.reminders.reopen}</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>{t.reminders.markDone}</span>
              </>
            )}
          </Button>

          <Button type="button" variant="outline" size="sm" touch disabled={busy} onClick={onEdit}>
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.reminders.editReminder}</span>
          </Button>

          <div className="ml-auto">
            <Popover open={menuOpen} onOpenChange={setMenuOpen} modal>
              <PopoverTrigger asChild>
                <Button
                  ref={moreButtonRef}
                  type="button"
                  variant="ghost"
                  size="iconTouch"
                  aria-label={t.reminders.moreActions}
                  aria-haspopup="menu"
                  disabled={busy}
                >
                  <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                </Button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                onEscapeKeyDown={(event) => {
                  event.stopPropagation();
                }}
                onCloseAutoFocus={(event) => {
                  // The delete question takes the focus.
                  if (openingConfirmRef.current) {
                    openingConfirmRef.current = false;
                    event.preventDefault();
                  }
                }}
                className="w-48 p-1"
              >
                <div role="menu" aria-label={t.reminders.moreActions}>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleSendTestAlert}
                    className="flex min-h-10 w-full items-center gap-2 rounded-sm px-3 py-2 text-left text-[13px] text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0"
                  >
                    <Bell className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                    <span>{t.reminders.sendTestAlert}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      openingConfirmRef.current = true;
                      setMenuOpen(false);
                      setConfirmingDelete(true);
                    }}
                    className="flex min-h-10 w-full items-center gap-2 rounded-sm px-3 py-2 text-left text-[13px] text-destructive hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.reminders.deleteReminder}</span>
                  </button>
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </div>

        {confirmingDelete ? (
          <ConfirmDeleteBanner
            prompt={t.reminders.confirmDeletePrompt}
            cancelLabel={t.reminders.cancel}
            confirmLabel={t.reminders.confirmDeleteButton}
            ariaLabel={t.reminders.deleteReminder}
            busy={busy}
            onCancel={() => setConfirmingDelete(false)}
            onConfirm={handleDeleteReminder}
            returnFocusRef={moreButtonRef}
          />
        ) : null}
      </div>

      {reminder.notes ? (
        <p className="max-w-[65ch] text-[15px] text-foreground">{reminder.notes}</p>
      ) : null}

      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[15px] font-semibold text-foreground">
            {t.reminders.advanceAlertsHeading}
          </h3>
          <span className="text-[13px] text-muted-foreground">
            {t.reminders.channelsPrefix}{" "}
            {[
              reminder.notifyEmail ? t.reminders.emailAlert : null,
              reminder.notifyPush ? t.reminders.pushAlert : null,
            ]
              .filter(Boolean)
              .join(" + ") || t.reminders.channelsNone}
          </span>
        </div>

        {reminder.alerts.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">{t.reminders.noScheduledAlerts}</p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border bg-background/70">
            {reminder.alerts.map((alert) => {
              const localizedLabel = formatAlertOffsetLabel(
                alert.offsetValue,
                alert.offsetUnit,
                locale,
              );
              const triggerMs = new Date(alert.triggerAt).getTime();
              const localTrigger = formatLocalDateTime(alert.triggerAt, locale);
              const isPastUnsent = !alert.sentAt && triggerMs < nowMs;
              const statusLabel = alert.sentAt
                ? `${t.reminders.sentPrefix} ${formatLocalDateTime(alert.sentAt, locale).dateLabel}`
                : isPastUnsent
                  ? t.reminders.pendingDispatchStatus
                  : t.reminders.scheduledStatus;

              return (
                <li
                  key={alert.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-[14px]"
                >
                  <span className="font-medium text-foreground">{localizedLabel}</span>
                  <span
                    className={cn(
                      "tabular-nums text-[13px]",
                      isPastUnsent ? "text-destructive" : "text-muted-foreground",
                    )}
                  >
                    {localTrigger.dateLabel} · {localTrigger.timeLabel} · {statusLabel}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <ReminderAttachments
        reminderId={reminder.id}
        attachments={reminder.attachments}
        busy={busy}
        onBusyChange={setBusy}
        onStatusMessage={setStatusMessage}
        onError={setError}
      />

      {statusMessage ? (
        <output className="block rounded-md border border-border bg-background px-4 py-2.5 text-[14px] text-foreground">
          {statusMessage}
        </output>
      ) : null}

      <FormError message={error} />
    </div>
  );
}
