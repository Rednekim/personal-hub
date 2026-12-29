"use client";

import { CheckCircle2, Circle, Paperclip, X } from "lucide-react";
import type * as React from "react";

import { ALLOWED_ATTACHMENT_MIMES, MAX_ATTACHMENT_BYTES } from "@/features/reminders/constants";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

interface ReminderChannelsSectionProps {
  mode: "create" | "edit";
  notifyEmail: boolean;
  notifyPush: boolean;
  onToggleEmail: () => void;
  onTogglePush: () => void;
  deliveryCapabilities?: {
    emailLive: boolean;
    pushLive: boolean;
  };
  pushSubscriptionCount: number;
  attachmentInputRef: React.RefObject<HTMLInputElement | null>;
  selectedFilename: string | null;
  onSelectedFilenameChange: (filename: string | null) => void;
  onFileError: (message: string | null) => void;
}

/** Notification channel toggles (email/push) and optional create-time file attachment picker. */
export function ReminderChannelsSection({
  mode,
  notifyEmail,
  notifyPush,
  onToggleEmail,
  onTogglePush,
  deliveryCapabilities,
  pushSubscriptionCount,
  attachmentInputRef,
  selectedFilename,
  onSelectedFilenameChange,
  onFileError,
}: ReminderChannelsSectionProps) {
  const { t } = useLocale();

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
    <div className="space-y-3 border-t border-border pt-4">
      <h3 className="font-sans text-[14px] font-semibold text-foreground">
        {t.reminders.channelsHeading}
      </h3>

      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          aria-pressed={notifyEmail}
          onClick={onToggleEmail}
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
          onClick={onTogglePush}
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
            accept={ALLOWED_ATTACHMENT_MIMES.join(",")}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file && file.size > MAX_ATTACHMENT_BYTES) {
                onFileError(`${file.name} ${t.reminders.fileTooLarge}`);
                onSelectedFilenameChange(null);
                event.target.value = "";
                return;
              }
              onFileError(null);
              onSelectedFilenameChange(file?.name ?? null);
            }}
            className="sr-only"
            aria-label={t.reminders.chooseFile}
            tabIndex={-1}
          />
          {selectedFilename ? (
            <div className="flex min-h-11 items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-border bg-background px-3.5 py-2 text-[13px]">
              <span className="inline-flex min-w-0 items-center gap-2 font-medium text-foreground">
                <Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="truncate">{selectedFilename}</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  onSelectedFilenameChange(null);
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
              <span className="text-[12px] text-muted-foreground">{t.reminders.optionalLabel}</span>
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}
