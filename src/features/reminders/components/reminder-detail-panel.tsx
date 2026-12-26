"use client";

import {
  Bell,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  MoreHorizontal,
  Paperclip,
  Pencil,
  RotateCcw,
  Trash2,
} from "lucide-react";
import Image from "next/image";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { badgeVariants } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cardSurfaceClass } from "@/components/ui/card";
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
import { formatLocalDateTime, formatRelativeCountdown } from "@/lib/format";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

/** Returns the semantic text color class for a reminder countdown based on urgency. */
export function getCountdownToneClass(
  dueAtIso: string,
  status: "active" | "completed",
  nowMs: number,
): string {
  if (status === "completed") {
    return "text-muted-foreground font-normal";
  }
  const diffDays = Math.ceil((new Date(dueAtIso).getTime() - nowMs) / (1000 * 60 * 60 * 24));
  if (diffDays <= 3) {
    return "text-destructive font-semibold";
  }
  if (diffDays <= 14) {
    return "text-foreground font-medium";
  }
  return "text-muted-foreground font-normal";
}

/** Returns pill chip classes for reminder countdown badges in the triage list. */
export function getCountdownBadgeClass(
  dueAtIso: string,
  status: "active" | "completed",
  nowMs: number,
): string {
  if (status === "completed") {
    return badgeVariants({ variant: "muted", size: "md" });
  }
  const dueMs = new Date(dueAtIso).getTime();
  if (dueMs < nowMs) {
    return badgeVariants({ variant: "danger", size: "md" });
  }
  const diffDays = Math.ceil((dueMs - nowMs) / (1000 * 60 * 60 * 24));
  if (diffDays <= 3) {
    return badgeVariants({ variant: "danger", size: "md" });
  }
  if (diffDays <= 14) {
    return badgeVariants({ variant: "neutral", size: "md" });
  }
  return badgeVariants({ variant: "muted", size: "md" });
}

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
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [openPreviews, setOpenPreviews] = useState<Record<string, boolean>>({});
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nowMs] = useState(() => Date.now());

  async function handleToggleStatus() {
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
      const message = "Could not update reminder status. Please try again.";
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
      const message = "Could not delete reminder. Please try again.";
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

  async function handleAttachmentUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    setError(null);
    setStatusMessage(null);
    setBusy(true);

    try {
      const formData = new FormData();
      formData.set("reminderId", reminder.id);
      formData.set("file", file);

      const result = await uploadAttachmentAction(formData);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      if (!result.ok) {
        setError(result.error);
        toast.error(result.error);
        return;
      }

      const attachedMsg = `${t.reminders.attachedPrefix} ${result.data.filename}.`;
      setStatusMessage(attachedMsg);
      toast.success(attachedMsg);
    } catch {
      const message = "Could not upload attachment. Please try again.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteAttachment(attachmentId: string) {
    setError(null);
    setStatusMessage(null);
    setBusy(true);
    try {
      const result = await deleteAttachmentAction({ id: attachmentId });
      if (!result.ok) {
        setError(result.error);
        toast.error(result.error);
        return;
      }
      toast.success(t.reminders.toastAttachmentRemoved);
    } catch {
      const message = "Could not delete attachment. Please try again.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  function toggleAttachmentPreview(attachmentId: string) {
    setOpenPreviews((prev) => ({ ...prev, [attachmentId]: !prev[attachmentId] }));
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
            <span suppressHydrationWarning className="font-medium text-foreground">
              {localDue.dateLabel} · {localDue.timeLabel}
            </span>{" "}
            ·{" "}
            <span
              suppressHydrationWarning
              className={getCountdownToneClass(reminder.dueAt, reminder.status, nowMs)}
            >
              {reminder.status === "completed" ? t.reminders.completedStatus : countdown}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="default"
            size="sm"
            disabled={busy}
            onClick={handleToggleStatus}
            className="min-h-[40px] sm:min-h-[34px]"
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
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={onEdit}
            className="min-h-[40px] sm:min-h-[34px]"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.reminders.editReminder}</span>
          </Button>

          <div className="relative ml-auto">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={t.reminders.moreActions}
              aria-expanded={menuOpen}
              disabled={busy}
              onClick={() => setMenuOpen((prev) => !prev)}
              className="min-h-[40px] min-w-[40px] px-2 sm:min-h-[34px] sm:min-w-[34px]"
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </Button>

            {menuOpen ? (
              <div
                role="menu"
                className={cn(
                  cardSurfaceClass,
                  "absolute right-0 top-full z-20 mt-1 w-48 p-1 shadow-md",
                )}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleSendTestAlert}
                  className="flex w-full items-center gap-2 rounded-sm px-3 py-2 text-left text-[13px] text-foreground hover:bg-muted"
                >
                  <Bell className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                  <span>{t.reminders.sendTestAlert}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setConfirmingDelete(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-sm px-3 py-2 text-left text-[13px] text-destructive hover:bg-muted"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.reminders.deleteReminder}</span>
                </button>
              </div>
            ) : null}
          </div>
        </div>

        {confirmingDelete ? (
          <div
            role="alertdialog"
            aria-label={t.reminders.deleteReminder}
            className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius)] border border-destructive/40 bg-danger-soft px-3.5 py-2.5 text-[13px]"
          >
            <span className="font-medium text-destructive">{t.reminders.confirmDeletePrompt}</span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => setConfirmingDelete(false)}
              >
                {t.reminders.cancel}
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={busy}
                onClick={handleDeleteReminder}
              >
                {t.reminders.confirmDeleteButton}
              </Button>
            </div>
          </div>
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

        <ul className="divide-y divide-border rounded-md border border-border bg-background/70">
          {reminder.alerts.map((alert) => {
            const localizedLabel = formatAlertOffsetLabel(
              alert.offsetValue,
              alert.offsetUnit as AlertOffsetUnit,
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
                  suppressHydrationWarning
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
          <div className="space-y-3">
            {reminder.attachments.map((att) => {
              const fileUrl = `/api/reminders/attachments/${att.id}`;
              const pdfEmbedUrl = `${fileUrl}#navpanes=0&view=FitH`;
              const downloadUrl = `${fileUrl}?download=1`;
              const isImage = att.contentType.startsWith("image/");
              const isPdf = att.contentType === "application/pdf";
              const isPreviewOpen = Boolean(openPreviews[att.id]);

              return (
                <div
                  key={att.id}
                  className="space-y-3 rounded-md border border-border bg-background p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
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

                    <button
                      type="button"
                      aria-label={`${t.reminders.removeAttachment} ${att.filename}`}
                      disabled={busy}
                      onClick={() => handleDeleteAttachment(att.id)}
                      className="min-h-8 shrink-0 rounded-full px-2 text-[13px] text-destructive underline-offset-4 hover:underline disabled:opacity-50"
                    >
                      {t.reminders.removeAttachment}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[13px]">
                    {isImage || isPdf ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => toggleAttachmentPreview(att.id)}
                        className={isPdf ? "hidden sm:inline-flex" : undefined}
                      >
                        {isPreviewOpen ? (
                          <>
                            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{t.reminders.hidePreview}</span>
                          </>
                        ) : (
                          <>
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{t.reminders.previewFile}</span>
                          </>
                        )}
                      </Button>
                    ) : null}

                    {isPdf ? (
                      <Button asChild variant="outline" size="sm" className="sm:hidden">
                        <a href={fileUrl} target="_blank" rel="noopener noreferrer">
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t.reminders.openPdf}</span>
                        </a>
                      </Button>
                    ) : null}

                    <a
                      href={fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={cn(
                        "h-8 items-center gap-1 rounded-full px-2 font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground",
                        isPdf ? "hidden sm:inline-flex" : "inline-flex",
                      )}
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.reminders.openInNewTab}</span>
                    </a>

                    <a
                      href={downloadUrl}
                      className="inline-flex h-8 items-center gap-1 rounded-full px-2 font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.reminders.download}</span>
                    </a>
                  </div>

                  {isPreviewOpen && isImage ? (
                    <div className="overflow-hidden rounded-[var(--radius)] border border-border bg-background p-2">
                      <Image
                        src={fileUrl}
                        alt={att.filename}
                        width={800}
                        height={420}
                        unoptimized
                        className="mx-auto max-h-[360px] w-full object-contain"
                      />
                    </div>
                  ) : null}

                  {isPreviewOpen && isPdf ? (
                    <div className="hidden overflow-hidden rounded-[var(--radius)] border border-border bg-background sm:block">
                      {/* oxlint-disable-next-line react/iframe-missing-sandbox -- Chromium blocks its built-in PDF viewer inside sandboxed iframes; src is a same-origin authenticated PDF with nosniff. */}
                      <iframe
                        src={pdfEmbedUrl}
                        title={att.filename}
                        className="h-[380px] w-full border-0 bg-background"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-card px-3 py-2 text-[12.5px] text-muted-foreground">
                        <span>{t.reminders.pdfPreviewHint}</span>
                        <a
                          href={fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
                        >
                          {t.reminders.openPrefix} {att.filename}
                        </a>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {statusMessage ? (
        <output className="block rounded-md border border-border bg-background px-4 py-2.5 text-[14px] text-foreground">
          {statusMessage}
        </output>
      ) : null}

      {error ? (
        <p role="alert" className="text-[14px] font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
