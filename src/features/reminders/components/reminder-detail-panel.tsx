"use client";

import {
  Bell,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Paperclip,
  RotateCcw,
  Trash2,
} from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  deleteAttachmentAction,
  deleteReminderAction,
  sendTestNotificationAction,
  toggleReminderStatusAction,
  uploadAttachmentAction,
} from "@/features/reminders/actions";
import { formatAlertOffsetLabel } from "@/features/reminders/lib/alert-schedule";
import type { ReminderView } from "@/features/reminders/queries";
import type { AlertOffsetUnit } from "@/features/reminders/schemas";
import { formatRelativeCountdown, formatUtcDate } from "@/lib/format";
import { useLocale } from "@/lib/i18n/context";

interface ReminderDetailPanelProps {
  reminder: ReminderView | null;
}

export function ReminderDetailPanel({ reminder }: ReminderDetailPanelProps) {
  const router = useRouter();
  const { locale, t } = useLocale();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);

  if (!reminder) {
    return (
      <div className="flex min-h-[360px] items-center justify-center rounded-md border border-border bg-card p-8 text-center text-[15px] text-muted-foreground">
        {t.reminders.emptyDetail}
      </div>
    );
  }

  async function handleToggleStatus() {
    if (!reminder) {
      return;
    }
    setBusy(true);
    try {
      const nextStatus = reminder.status === "completed" ? "active" : "completed";
      const result = await toggleReminderStatusAction({ id: reminder.id, status: nextStatus });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(
        nextStatus === "completed" ? t.reminders.reminderCompleted : t.reminders.reminderReopened,
      );
      router.refresh();
    } catch {
      toast.error(t.reminders.actionError);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteReminder() {
    if (!reminder) {
      return;
    }
    setBusy(true);
    try {
      const result = await deleteReminderAction({ id: reminder.id });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(t.reminders.reminderDeleted);
      router.refresh();
    } catch {
      toast.error(t.reminders.actionError);
    } finally {
      setBusy(false);
    }
  }

  async function handleSendTestAlert() {
    if (!reminder) {
      return;
    }
    setBusy(true);

    try {
      const result = await sendTestNotificationAction({ reminderId: reminder.id });

      if (!result.ok) {
        toast.error(result.error);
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
            await registration.showNotification(`PersonalHub: ${reminder.title}`, {
              body: `${t.reminders.duePrefix} ${formatUtcDate(reminder.dueAt, locale)}`,
              icon: "/icons/icon-192.png",
              data: { url: "/reminders" },
            });
          } else {
            const fallbackNotification = new Notification(`PersonalHub: ${reminder.title}`, {
              body: `${t.reminders.duePrefix} ${formatUtcDate(reminder.dueAt, locale)}`,
            });
            void fallbackNotification;
          }
        } catch {
          // Notification display fallback is already recorded in the in-app delivery log.
        }
      }

      toast.success(t.reminders.testAlertRecorded, {
        description: `${result.data.emailCount} email, ${result.data.pushCount} push. ${t.reminders.checkPreviewBelow}`,
      });
      router.refresh();
    } catch {
      toast.error(t.reminders.actionError);
    } finally {
      setBusy(false);
    }
  }

  async function handleAttachmentUpload(event: React.ChangeEvent<HTMLInputElement>) {
    if (!reminder) {
      return;
    }
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    setBusy(true);

    try {
      const formData = new FormData();
      formData.set("reminderId", reminder.id);
      formData.set("file", file);

      const result = await uploadAttachmentAction(formData);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(`${t.reminders.attachedPrefix} ${result.data.filename}.`);
      router.refresh();
    } catch {
      toast.error(t.reminders.actionError);
    } finally {
      setBusy(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  async function handleDeleteAttachment(attachmentId: string) {
    setBusy(true);
    try {
      const result = await deleteAttachmentAction({ id: attachmentId });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(t.reminders.attachmentRemoved);
      router.refresh();
    } catch {
      toast.error(t.reminders.actionError);
    } finally {
      setBusy(false);
    }
  }

  const dueDateObj = new Date(reminder.dueAt);
  const countdown = formatRelativeCountdown(dueDateObj, undefined, locale);

  return (
    <section
      aria-label={reminder.title}
      className="space-y-6 rounded-md border border-border bg-card p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
        <div className="min-w-0 space-y-1">
          <h2 className="text-xl font-semibold tracking-[-0.02em] text-foreground">
            {reminder.title}
          </h2>
          <p className="tabular-nums text-[14px] text-muted-foreground">
            {reminder.kind === "deadline" ? t.reminders.kindDeadline : t.reminders.kindOneOff} ·{" "}
            {t.reminders.duePrefix}{" "}
            <span className="font-medium text-foreground">
              {formatUtcDate(reminder.dueAt, locale)}
            </span>{" "}
            ·{" "}
            <span
              className={
                reminder.status === "completed"
                  ? "text-muted-foreground"
                  : "font-medium text-accent-red"
              }
            >
              {reminder.status === "completed" ? t.reminders.completedStatus : countdown}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={handleSendTestAlert}
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            <span>{t.reminders.sendTestAlert}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={handleToggleStatus}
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
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`${t.reminders.removeAttachment} ${reminder.title}`}
            disabled={busy}
            onClick={handleDeleteReminder}
            className="text-destructive hover:bg-muted hover:text-destructive"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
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

        <ul className="divide-y divide-border rounded-md border border-border bg-background/70">
          {reminder.alerts.map((alert) => {
            const localizedLabel = formatAlertOffsetLabel(
              alert.offsetValue,
              alert.offsetUnit as AlertOffsetUnit,
              locale,
            );
            return (
              <li
                key={alert.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[14px]"
              >
                <span className="font-medium text-foreground">{localizedLabel}</span>
                <span className="tabular-nums text-[13px] text-muted-foreground">
                  {formatUtcDate(alert.triggerAt, locale)} ·{" "}
                  {alert.sentAt
                    ? `${t.reminders.sentPrefix} ${formatUtcDate(alert.sentAt, locale)}`
                    : t.reminders.scheduledStatus}
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="space-y-3 border-t border-border pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-[15px] font-semibold text-foreground">
            {t.reminders.attachmentsHeading} ({reminder.attachments.length})
          </h3>
          <div>
            <input
              ref={fileInputRef}
              id={`attachment-upload-${reminder.id}`}
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              disabled={busy}
              onChange={handleAttachmentUpload}
              className="sr-only"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
            >
              <Paperclip className="h-4 w-4" aria-hidden="true" />
              <span>{t.reminders.attachImageOrPdf}</span>
            </Button>
          </div>
        </div>

        {reminder.attachments.length === 0 ? (
          <p className="text-[14px] text-muted-foreground">{t.reminders.noAttachments}</p>
        ) : (
          <div className="space-y-4">
            {reminder.attachments.map((att) => {
              const fileUrl = `/api/reminders/attachments/${att.id}`;
              const downloadUrl = `${fileUrl}?download=1`;
              const isImage = att.contentType.startsWith("image/");
              const isPdf = att.contentType === "application/pdf";

              return (
                <div
                  key={att.id}
                  className="space-y-3 rounded-md border border-border bg-background p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <FileText
                        className="h-4 w-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span className="truncate text-[14px] font-medium text-foreground">
                        {att.filename}
                      </span>
                      <span className="tabular-nums shrink-0 text-[13px] text-muted-foreground">
                        ({Math.max(1, Math.round(att.sizeBytes / 1024))} KB)
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[13px]">
                      <a
                        href={fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4 hover:text-accent-red"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.reminders.openInNewTab}</span>
                      </a>
                      <a
                        href={downloadUrl}
                        className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4 hover:text-accent-red"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.reminders.download}</span>
                      </a>
                      <button
                        type="button"
                        aria-label={`${t.reminders.removeAttachment} ${att.filename}`}
                        disabled={busy}
                        onClick={() => handleDeleteAttachment(att.id)}
                        className="text-destructive underline-offset-4 hover:underline disabled:opacity-50"
                      >
                        {t.reminders.removeAttachment}
                      </button>
                    </div>
                  </div>

                  {isImage ? (
                    <div className="overflow-hidden rounded-sm border border-border bg-background p-2">
                      <Image
                        src={fileUrl}
                        alt={att.filename}
                        width={800}
                        height={420}
                        unoptimized
                        className="mx-auto max-h-[420px] w-full object-contain"
                      />
                    </div>
                  ) : null}

                  {isPdf ? (
                    <div className="overflow-hidden rounded-sm border border-border bg-white">
                      <object
                        data={fileUrl}
                        type="application/pdf"
                        aria-label={att.filename}
                        className="h-[420px] w-full sm:h-[460px]"
                      >
                        <div className="flex h-[220px] flex-col items-center justify-center gap-3 p-6 text-center text-[14px] text-muted-foreground">
                          <p>{t.reminders.pdfUnavailable}</p>
                          <a
                            href={fileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-medium text-foreground underline underline-offset-4"
                          >
                            {t.reminders.openPrefix} {att.filename}
                          </a>
                        </div>
                      </object>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
