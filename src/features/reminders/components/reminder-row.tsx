"use client";

import { BellRing, Check, Mail, Paperclip } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { formatAlertOffsetLabel } from "@/features/reminders/lib/alert-schedule";
import type { ReminderView } from "@/features/reminders/queries";
import type { AlertOffsetUnit } from "@/features/reminders/schemas";
import { formatLocalDateTime, formatRelativeCountdown } from "@/lib/format";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

import { getCountdownBadgeClass } from "./reminder-detail-panel";

interface ReminderRowProps {
  item: ReminderView;
  nowMs: number;
  selectedDayIso?: string | null;
  matchesDue?: boolean;
  matchingAlertIds?: readonly string[];
  onToggleStatus: (item: ReminderView) => void;
  onOpenDetail: (reminderId: string) => void;
}

const EMPTY_ALERT_IDS: readonly string[] = [];

/** High-density grouped reminder row with 44px completion toggle, local time, alert tags, channels, and slip pill. */
export function ReminderRow({
  item,
  nowMs,
  selectedDayIso = null,
  matchesDue = true,
  matchingAlertIds = EMPTY_ALERT_IDS,
  onToggleStatus,
  onOpenDetail,
}: ReminderRowProps) {
  const { locale, t } = useLocale();
  const isDone = item.status === "completed";
  const localDue = formatLocalDateTime(item.dueAt, locale);
  const countdown = formatRelativeCountdown(new Date(item.dueAt), new Date(nowMs), locale);
  const firstAttachment = item.attachments[0] ?? null;
  const fileCountLabel =
    item.attachments.length === 1
      ? `1 ${t.reminders.fileSingular}`
      : `${item.attachments.length} ${t.reminders.filePlural}`;

  const matchedViaAlertOnly = Boolean(selectedDayIso) && !matchesDue && matchingAlertIds.length > 0;
  const showAlertTags =
    (item.kind === "deadline" && item.alerts.length > 0) || matchingAlertIds.length > 0;

  return (
    <li
      className={cn(
        "flex items-start gap-1.5 pr-3 transition-colors duration-150 hover:bg-muted/45 sm:items-center sm:gap-2 sm:pr-4",
        isDone && "opacity-65",
      )}
    >
      {/* 44x44px hit-area completion checkbox */}
      <button
        type="button"
        onClick={() => onToggleStatus(item)}
        aria-label={
          isDone ? `${t.reminders.reopen} ${item.title}` : `${t.reminders.markDone} ${item.title}`
        }
        aria-pressed={isDone}
        className="mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:mt-0"
      >
        <span
          className={cn(
            "flex h-5 w-5 items-center justify-center rounded-full border transition-colors duration-150",
            isDone
              ? "border-primary bg-primary text-primary-foreground"
              : "border-input bg-background hover:border-foreground",
          )}
        >
          {isDone ? <Check className="h-3 w-3" aria-hidden="true" /> : null}
        </span>
      </button>

      <div className="flex min-w-0 flex-1 flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <button
          type="button"
          onClick={() => onOpenDetail(item.id)}
          className="min-w-0 flex-1 space-y-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={cn(
                "line-clamp-2 text-[15px] font-semibold leading-snug text-foreground",
                isDone && "line-through",
              )}
            >
              {item.title}
            </span>
            {matchedViaAlertOnly ? (
              <Badge variant="neutral" size="xs">
                {t.reminders.advanceAlertMatchBadge}
              </Badge>
            ) : null}
          </div>

          <div className="tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px] text-muted-foreground">
            <span suppressHydrationWarning>
              {localDue.dateLabel} · {localDue.timeLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {item.kind === "deadline" ? t.reminders.kindDeadline : t.reminders.kindOneOff}
            </span>
            {item.kind === "one_off" && !showAlertTags && item.alerts[0] ? (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {formatAlertOffsetLabel(
                    item.alerts[0].offsetValue,
                    item.alerts[0].offsetUnit as AlertOffsetUnit,
                    locale,
                  )}
                </span>
              </>
            ) : null}
            {item.notifyEmail || item.notifyPush ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  {item.notifyEmail ? (
                    <>
                      <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="sr-only">{t.reminders.emailAlert}</span>
                    </>
                  ) : null}
                  {item.notifyPush ? (
                    <>
                      <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="sr-only">{t.reminders.pushAlert}</span>
                    </>
                  ) : null}
                </span>
              </>
            ) : null}
          </div>

          {showAlertTags ? (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {item.alerts.map((alert) => {
                const isMatched = matchingAlertIds.includes(alert.id);
                const label = formatAlertOffsetLabel(
                  alert.offsetValue,
                  alert.offsetUnit as AlertOffsetUnit,
                  locale,
                );
                return (
                  <span
                    key={alert.id}
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11.5px] leading-tight",
                      isMatched
                        ? "border border-primary bg-muted font-medium text-foreground"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {label}
                  </span>
                );
              })}
            </div>
          ) : null}
        </button>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 sm:justify-end sm:gap-2.5">
          {firstAttachment ? (
            <a
              href={`/api/reminders/attachments/${firstAttachment.id}`}
              target="_blank"
              rel="noopener noreferrer"
              title={firstAttachment.filename}
              onClick={(event) => event.stopPropagation()}
              className="inline-flex min-h-9 max-w-[200px] shrink-0 items-center gap-1.5 rounded-full border border-border bg-background px-3 text-[12.5px] font-medium text-foreground transition-colors hover:bg-muted sm:min-h-8"
            >
              <Paperclip className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden truncate sm:inline">{t.reminders.openSlip}</span>
              <span className="truncate sm:hidden">{fileCountLabel}</span>
            </a>
          ) : null}

          <button
            type="button"
            suppressHydrationWarning
            aria-label={`${item.title}: ${isDone ? t.reminders.doneLabel : countdown}`}
            onClick={() => onOpenDetail(item.id)}
            className={cn(
              "shrink-0 transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              getCountdownBadgeClass(item.dueAt, item.status, nowMs),
            )}
          >
            {isDone ? t.reminders.doneLabel : countdown}
          </button>
        </div>
      </div>
    </li>
  );
}
