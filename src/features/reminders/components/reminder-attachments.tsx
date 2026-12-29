"use client";

import { Download, ExternalLink, Eye, EyeOff, FileText, Paperclip } from "lucide-react";
import Image from "next/image";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ConfirmDeleteBanner } from "@/components/ui/confirm-delete-banner";
import { deleteAttachmentAction, uploadAttachmentAction } from "@/features/reminders/actions";
import { ALLOWED_ATTACHMENT_MIMES, MAX_ATTACHMENT_BYTES } from "@/features/reminders/constants";
import type { ReminderView } from "@/features/reminders/queries";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

interface ReminderAttachmentsProps {
  reminderId: string;
  attachments: ReminderView["attachments"];
  busy: boolean;
  onBusyChange: (nextBusy: boolean) => void;
  onStatusMessage: (message: string | null) => void;
  onError: (message: string | null) => void;
}

/** Attachment upload, download, removal, and inline image/PDF preview list for a reminder. */
export function ReminderAttachments({
  reminderId,
  attachments,
  busy,
  onBusyChange,
  onStatusMessage,
  onError,
}: ReminderAttachmentsProps) {
  const { t } = useLocale();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [openPreviews, setOpenPreviews] = useState<Record<string, boolean>>({});
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  async function handleAttachmentUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    onError(null);
    onStatusMessage(null);

    if (file.size > MAX_ATTACHMENT_BYTES) {
      const message = `${file.name} ${t.reminders.fileTooLarge}`;
      onError(message);
      toast.error(message);
      event.target.value = "";
      return;
    }

    onBusyChange(true);

    try {
      const formData = new FormData();
      formData.set("reminderId", reminderId);
      formData.set("file", file);

      const result = await uploadAttachmentAction(formData);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      if (!result.ok) {
        onError(result.error);
        toast.error(result.error);
        return;
      }

      const attachedMsg = `${t.reminders.attachedPrefix} ${result.data.filename}.`;
      onStatusMessage(attachedMsg);
      toast.success(attachedMsg);
    } catch {
      const message = t.reminders.uploadAttachmentError;
      onError(message);
      toast.error(message);
    } finally {
      onBusyChange(false);
    }
  }

  async function handleDeleteAttachment(attachmentId: string) {
    onError(null);
    onStatusMessage(null);
    onBusyChange(true);
    try {
      const result = await deleteAttachmentAction({ id: attachmentId });
      if (!result.ok) {
        onError(result.error);
        toast.error(result.error);
        return;
      }
      toast.success(t.reminders.toastAttachmentRemoved);
    } catch {
      const message = t.reminders.deleteAttachmentError;
      onError(message);
      toast.error(message);
    } finally {
      onBusyChange(false);
    }
  }

  function toggleAttachmentPreview(attachmentId: string) {
    setOpenPreviews((prev) => ({ ...prev, [attachmentId]: !prev[attachmentId] }));
  }

  return (
    <div className="space-y-3 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-[15px] font-semibold text-foreground">
          {t.reminders.attachmentsHeading} ({attachments.length})
        </h3>
        <div>
          <input
            ref={fileInputRef}
            id={`attachment-upload-${reminderId}`}
            type="file"
            accept={ALLOWED_ATTACHMENT_MIMES.join(",")}
            disabled={busy}
            onChange={handleAttachmentUpload}
            className="sr-only"
            aria-label={t.reminders.attachImageOrPdf}
            tabIndex={-1}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            touch
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
          >
            <Paperclip className="h-4 w-4" aria-hidden="true" />
            <span>{t.reminders.attachImageOrPdf}</span>
          </Button>
        </div>
      </div>

      {attachments.length === 0 ? (
        <p className="text-[14px] text-muted-foreground">{t.reminders.noAttachments}</p>
      ) : (
        <div className="space-y-3">
          {attachments.map((att) => {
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
                    onClick={() => setConfirmingId(att.id)}
                    className="min-h-11 min-w-11 shrink-0 rounded-full px-2 text-[13px] text-destructive underline-offset-4 hover:underline disabled:opacity-50"
                  >
                    {t.reminders.removeAttachment}
                  </button>
                </div>

                {confirmingId === att.id ? (
                  <ConfirmDeleteBanner
                    prompt={t.reminders.confirmRemoveAttachmentPrompt}
                    cancelLabel={t.reminders.cancel}
                    confirmLabel={t.reminders.removeAttachment}
                    busy={busy}
                    onCancel={() => setConfirmingId(null)}
                    onConfirm={() => handleDeleteAttachment(att.id)}
                  />
                ) : null}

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
  );
}
