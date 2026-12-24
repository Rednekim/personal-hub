"use client";

import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Paperclip,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import {
  createReminderAction,
  loadSampleRemindersAction,
  toggleReminderStatusAction,
} from "@/features/reminders/actions";
import type { RemindersPageData, ReminderView } from "@/features/reminders/queries";
import { formatRelativeCountdown, formatUtcDate } from "@/lib/format";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

import { NotificationCenter } from "./notification-center";
import { getCountdownToneClass, ReminderDetailPanel } from "./reminder-detail-panel";
import { localDateTimeToUtcParts, ReminderForm, toLocalDateInput } from "./reminder-form";

interface RemindersWorkspaceProps {
  data: RemindersPageData;
}

type ReminderFilterTab = "all" | "deadline" | "one_off" | "completed";
type SheetState =
  | { kind: "closed" }
  | { kind: "detail"; reminderId: string }
  | { kind: "create" }
  | { kind: "edit"; reminderId: string };

interface UndoToastState {
  reminderId: string;
  title: string;
  previousStatus: "active" | "completed";
  appliedStatus: "active" | "completed";
}

function getTomorrowLocalDate(): string {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return toLocalDateInput(tomorrow);
}

/** Focused triage list with inline quick-add, time grouping, 1-tap slip access, and slide-over sheet. */
export function RemindersWorkspace({ data }: RemindersWorkspaceProps) {
  const router = useRouter();
  const { locale, t } = useLocale();

  const [filterTab, setFilterTab] = useState<ReminderFilterTab>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [sheet, setSheet] = useState<SheetState>({ kind: "closed" });
  const [deliveryOpen, setDeliveryOpen] = useState(false);

  const [quickTitle, setQuickTitle] = useState("");
  const [quickDate, setQuickDate] = useState(getTomorrowLocalDate);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [optimisticStatuses, setOptimisticStatuses] = useState<
    Record<string, "active" | "completed">
  >({});
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [nowMs] = useState(() => Date.now());

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) {
        clearTimeout(undoTimerRef.current);
      }
    };
  }, []);

  const reminders: ReminderView[] = data.reminders.map((item) => {
    const override = optimisticStatuses[item.id];
    return override ? { ...item, status: override } : item;
  });

  const activeReminders = reminders.filter((item) => item.status === "active");
  const completedReminders = reminders.filter((item) => item.status === "completed");
  const overdueCount = activeReminders.filter(
    (item) => new Date(item.dueAt).getTime() < nowMs,
  ).length;

  const counts = {
    all: activeReminders.length,
    deadline: activeReminders.filter((item) => item.kind === "deadline").length,
    one_off: activeReminders.filter((item) => item.kind === "one_off").length,
    completed: completedReminders.length,
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredReminders = reminders.filter((item) => {
    if (filterTab === "completed") {
      if (item.status !== "completed") {
        return false;
      }
    } else {
      if (item.status !== "active") {
        return false;
      }
      if (filterTab === "deadline" && item.kind !== "deadline") {
        return false;
      }
      if (filterTab === "one_off" && item.kind !== "one_off") {
        return false;
      }
    }

    if (normalizedQuery) {
      return (
        item.title.toLowerCase().includes(normalizedQuery) ||
        item.notes.toLowerCase().includes(normalizedQuery)
      );
    }
    return true;
  });

  const sevenDaysMs = nowMs + 7 * 24 * 60 * 60 * 1000;
  const groups =
    filterTab === "completed"
      ? [
          {
            id: "completed",
            label: t.reminders.groupCompleted,
            urgent: false,
            items: filteredReminders,
          },
        ]
      : [
          {
            id: "overdue",
            label: t.reminders.groupOverdue,
            urgent: true,
            items: filteredReminders.filter((item) => new Date(item.dueAt).getTime() < nowMs),
          },
          {
            id: "next7",
            label: t.reminders.groupNext7Days,
            urgent: false,
            items: filteredReminders.filter((item) => {
              const dueMs = new Date(item.dueAt).getTime();
              return dueMs >= nowMs && dueMs <= sevenDaysMs;
            }),
          },
          {
            id: "later",
            label: t.reminders.groupLater,
            urgent: false,
            items: filteredReminders.filter((item) => new Date(item.dueAt).getTime() > sevenDaysMs),
          },
        ].filter((group) => group.items.length > 0);

  const activeSheetReminder =
    sheet.kind === "detail" || sheet.kind === "edit"
      ? (reminders.find((item) => item.id === sheet.reminderId) ?? null)
      : null;

  function showUndoToast(toast: UndoToastState) {
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
    }
    setUndoToast(toast);
    undoTimerRef.current = setTimeout(() => {
      setUndoToast(null);
    }, 5500);
  }

  async function handleQuickToggleStatus(item: ReminderView) {
    const previousStatus = item.status;
    const nextStatus = previousStatus === "completed" ? "active" : "completed";

    setError(null);
    setOptimisticStatuses((prev) => ({ ...prev, [item.id]: nextStatus }));
    showUndoToast({
      reminderId: item.id,
      title: item.title,
      previousStatus,
      appliedStatus: nextStatus,
    });

    const result = await toggleReminderStatusAction({ id: item.id, status: nextStatus });
    if (!result.ok) {
      setOptimisticStatuses((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      setUndoToast(null);
      setError(result.error);
      return;
    }

    router.refresh();
  }

  async function handleUndoStatus() {
    if (!undoToast) {
      return;
    }
    const target = undoToast;
    setUndoToast(null);
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
    }

    setOptimisticStatuses((prev) => ({ ...prev, [target.reminderId]: target.previousStatus }));
    const result = await toggleReminderStatusAction({
      id: target.reminderId,
      status: target.previousStatus,
    });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  }

  async function handleQuickAdd(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = quickTitle.trim();
    if (trimmed.length < 2) {
      setSheet({ kind: "create" });
      return;
    }

    setError(null);
    setBusy(true);
    const utcParts = localDateTimeToUtcParts(quickDate, "09:00");
    const formData = new FormData();
    formData.set("title", trimmed);
    formData.set("notes", "");
    formData.set("kind", "one_off");
    formData.set("dueDate", utcParts.dueDate);
    formData.set("dueTime", utcParts.dueTime);
    formData.set("notifyEmail", "true");
    formData.set("notifyPush", "true");
    formData.set("alertsJson", JSON.stringify([{ offsetValue: 1, offsetUnit: "days" }]));

    const result = await createReminderAction(formData);
    setBusy(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    setQuickTitle("");
    setQuickDate(getTomorrowLocalDate());
    router.refresh();
  }

  async function handleLoadSamples() {
    setError(null);
    setBusy(true);
    const result = await loadSampleRemindersAction();
    setBusy(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  }

  const deviceUnit =
    data.pushSubscriptionCount === 1 ? t.reminders.deviceSingular : t.reminders.devicePlural;

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-[-0.03em] sm:text-3xl">{t.reminders.title}</h1>
        <p className="tabular-nums text-[14px] text-muted-foreground">
          {activeReminders.length} {t.reminders.activeSummary}
          {overdueCount > 0 ? (
            <>
              {" "}
              ·{" "}
              <span className="font-medium text-accent-red">
                {overdueCount} {t.reminders.overdueSummary}
              </span>
            </>
          ) : null}
        </p>
      </div>

      {/* Single calm quick-add entry point */}
      <form
        onSubmit={handleQuickAdd}
        className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-card p-2.5"
      >
        <input
          type="text"
          value={quickTitle}
          onChange={(event) => setQuickTitle(event.target.value)}
          placeholder={t.reminders.quickAddPlaceholder}
          aria-label={t.reminders.titleLabel}
          className="h-10 min-w-[200px] flex-1 rounded-md border border-input bg-background px-3 text-[15px] placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <input
          type="date"
          value={quickDate}
          onChange={(event) => setQuickDate(event.target.value)}
          aria-label={t.reminders.dueDateLabel}
          className="tabular-nums h-10 w-[148px] rounded-md border border-input bg-background px-2.5 text-[14px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <Button type="submit" disabled={busy} className="h-10 px-4">
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>{t.reminders.quickAddButton}</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => setSheet({ kind: "create" })}
          className="h-10 px-3"
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          <span>{t.reminders.moreOptions}</span>
        </Button>
      </form>

      {error ? (
        <p role="alert" className="text-[14px] font-medium text-destructive">
          {error}
        </p>
      ) : null}

      {reminders.length === 0 ? (
        <section
          aria-label={t.reminders.title}
          className="flex flex-col items-center justify-center gap-4 rounded-md border border-border bg-card px-6 py-14 text-center"
        >
          <div className="space-y-1">
            <h2 className="text-xl font-semibold tracking-[-0.02em]">
              {t.reminders.emptyZeroTitle}
            </h2>
            <p className="max-w-md text-[15px] text-muted-foreground">
              {t.reminders.emptyZeroBody}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button type="button" onClick={() => setSheet({ kind: "create" })}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{t.reminders.newReminder}</span>
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={handleLoadSamples}>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>{t.reminders.loadSamples}</span>
            </Button>
          </div>
        </section>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <fieldset
              aria-label={t.reminders.title}
              className="inline-flex w-full justify-between rounded-md border border-border bg-muted p-0.5 sm:w-auto sm:justify-start"
            >
              {(
                [
                  { id: "all", label: t.reminders.tabAllActive, count: counts.all },
                  { id: "deadline", label: t.reminders.tabDeadlines, count: counts.deadline },
                  { id: "one_off", label: t.reminders.tabOneOff, count: counts.one_off },
                  { id: "completed", label: t.reminders.tabCompleted, count: counts.completed },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={filterTab === tab.id}
                  onClick={() => setFilterTab(tab.id)}
                  className={cn(
                    "inline-flex min-h-[38px] items-center gap-1 rounded-sm px-2 text-[12.5px] font-medium transition-colors duration-150 sm:min-h-[32px] sm:gap-1.5 sm:px-3 sm:text-[13px]",
                    filterTab === tab.id
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span>{tab.label}</span>
                  <span className="tabular-nums text-[11.5px] opacity-75 sm:text-[12px]">
                    {tab.count}
                  </span>
                </button>
              ))}
            </fieldset>

            <div className="relative w-full sm:w-56">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder={t.reminders.searchPlaceholder}
                aria-label={t.reminders.searchPlaceholder}
                className="h-9 w-full rounded-md border border-input bg-background pl-9 pr-3 text-[13px] placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
          </div>

          {filteredReminders.length === 0 ? (
            <section
              aria-label={t.reminders.title}
              className="rounded-md border border-border bg-card px-6 py-10 text-center text-[15px] text-muted-foreground"
            >
              {normalizedQuery
                ? t.reminders.emptySearch
                : filterTab === "completed"
                  ? t.reminders.emptyCompleted
                  : t.reminders.emptyList}
            </section>
          ) : (
            <div className="space-y-4">
              {groups.map((group) => (
                <section key={group.id} aria-label={group.label} className="space-y-1.5">
                  <div className="flex items-center justify-between px-0.5">
                    <h2
                      className={cn(
                        "flex items-center gap-2 font-sans text-[13px] font-semibold",
                        group.urgent ? "text-destructive" : "text-muted-foreground",
                      )}
                    >
                      {group.urgent ? (
                        <span aria-hidden="true" className="h-2 w-2 rounded-full bg-accent-red" />
                      ) : null}
                      <span>
                        {group.label} ({group.items.length})
                      </span>
                    </h2>
                  </div>

                  <ul className="divide-y divide-border rounded-md border border-border bg-card">
                    {group.items.map((item) => {
                      const isDone = item.status === "completed";
                      const countdown = formatRelativeCountdown(
                        new Date(item.dueAt),
                        new Date(nowMs),
                        locale,
                      );
                      const firstAttachment = item.attachments[0] ?? null;
                      const fileCountLabel =
                        item.attachments.length === 1
                          ? `1 ${t.reminders.fileSingular}`
                          : `${item.attachments.length} ${t.reminders.filePlural}`;

                      return (
                        <li
                          key={item.id}
                          className={cn(
                            "flex items-center gap-1.5 pr-3 transition-colors duration-150 hover:bg-muted/45 sm:gap-2 sm:pr-4",
                            isDone && "opacity-65",
                          )}
                        >
                          {/* 44x44px hit-area completion checkbox */}
                          <button
                            type="button"
                            onClick={() => handleQuickToggleStatus(item)}
                            aria-label={
                              isDone
                                ? `${t.reminders.reopen} ${item.title}`
                                : `${t.reminders.markDone} ${item.title}`
                            }
                            aria-pressed={isDone}
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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

                          <div className="flex min-w-0 flex-1 items-center justify-between gap-2 py-3 sm:gap-3">
                            <button
                              type="button"
                              onClick={() => setSheet({ kind: "detail", reminderId: item.id })}
                              className="min-w-0 flex-1 space-y-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <div
                                className={cn(
                                  "line-clamp-2 text-[15px] font-semibold leading-snug text-foreground",
                                  isDone && "line-through",
                                )}
                              >
                                {item.title}
                              </div>
                              <div className="tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px] text-muted-foreground">
                                <span>{formatUtcDate(item.dueAt, locale)}</span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {item.kind === "deadline"
                                    ? t.reminders.kindDeadline
                                    : t.reminders.kindOneOff}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {item.alerts.length}{" "}
                                  {item.alerts.length === 1
                                    ? t.reminders.alertSingular
                                    : t.reminders.alertPlural}
                                </span>
                              </div>
                            </button>

                            <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
                              {firstAttachment ? (
                                <a
                                  href={`/api/reminders/attachments/${firstAttachment.id}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={firstAttachment.filename}
                                  className="order-2 inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-border bg-background px-2 text-[12px] font-medium text-foreground transition-colors hover:bg-muted sm:order-1 sm:h-8 sm:px-2.5 sm:text-[12.5px]"
                                >
                                  <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span className="hidden sm:inline">{t.reminders.openSlip}</span>
                                  <span className="sm:hidden">{fileCountLabel}</span>
                                </a>
                              ) : null}

                              <button
                                type="button"
                                onClick={() => setSheet({ kind: "detail", reminderId: item.id })}
                                className={cn(
                                  "tabular-nums order-1 shrink-0 text-right text-[13px] sm:order-2 sm:min-w-[108px]",
                                  getCountdownToneClass(item.dueAt, item.status, nowMs),
                                )}
                              >
                                {isDone ? t.reminders.doneLabel : countdown}
                              </button>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </>
      )}

      {/* Collapsed single-line delivery strip */}
      <div className="overflow-hidden rounded-md border border-border bg-card">
        <button
          type="button"
          aria-expanded={deliveryOpen}
          onClick={() => setDeliveryOpen((prev) => !prev)}
          className="flex min-h-[44px] w-full flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-left text-[13px] text-muted-foreground transition-colors hover:bg-muted/50"
        >
          <span className="tabular-nums">
            <strong className="font-medium text-foreground">
              {t.reminders.deliveryStatusPrefix}:
            </strong>{" "}
            Email {data.deliveryCapabilities.emailLive ? t.reminders.emailLive : "preview"} ·{" "}
            {data.pushSubscriptionCount > 0
              ? `${t.reminders.pushOn} (${data.pushSubscriptionCount} ${deviceUnit})`
              : `${t.reminders.pushOff} (0 ${t.reminders.devicePlural})`}
          </span>
          <span className="inline-flex items-center gap-1 font-medium text-foreground">
            <span>{t.reminders.deliverySettingsLog}</span>
            {deliveryOpen ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </span>
        </button>

        {deliveryOpen ? (
          <NotificationCenter
            logs={data.notificationLogs}
            pushSubscriptionCount={data.pushSubscriptionCount}
            capabilities={data.deliveryCapabilities}
            embedded
          />
        ) : null}
      </div>

      {/* Undo toast for quick-complete */}
      {undoToast ? (
        <output
          aria-live="polite"
          className="fixed bottom-20 left-1/2 z-40 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-md border border-primary bg-primary px-4 py-2.5 text-[14px] text-primary-foreground shadow-lg lg:bottom-6"
        >
          <span className="min-w-0 truncate">
            {undoToast.appliedStatus === "completed"
              ? t.reminders.markedDoneToast
              : t.reminders.reopenedToast}
            : {undoToast.title}
          </span>
          <button
            type="button"
            onClick={handleUndoStatus}
            className="shrink-0 rounded-sm bg-primary-foreground px-2.5 py-1 text-[13px] font-semibold text-primary hover:opacity-90"
          >
            {t.reminders.undo}
          </button>
        </output>
      ) : null}

      {/* Shared accessible slide-over Sheet for detail, create, and edit */}
      <Sheet
        open={sheet.kind !== "closed"}
        onOpenChange={(open) => {
          if (!open) {
            setSheet({ kind: "closed" });
          }
        }}
      >
        <SheetContent>
          <div className="flex items-center justify-between border-b border-border px-4 py-3 sm:px-6">
            <button
              type="button"
              onClick={() => setSheet({ kind: "closed" })}
              className="inline-flex min-h-[36px] items-center gap-1.5 text-[14px] font-medium text-muted-foreground hover:text-foreground sm:hidden"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>{t.reminders.backToReminders}</span>
            </button>

            <SheetTitle className="hidden text-[15px] font-semibold sm:block">
              {sheet.kind === "create"
                ? t.reminders.createTitle
                : sheet.kind === "edit"
                  ? t.reminders.editTitle
                  : t.reminders.title}
            </SheetTitle>
            <SheetDescription className="sr-only">
              {sheet.kind === "create"
                ? t.reminders.createTitle
                : sheet.kind === "edit"
                  ? t.reminders.editTitle
                  : (activeSheetReminder?.title ?? t.reminders.title)}
            </SheetDescription>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t.reminders.closeForm}
              onClick={() => setSheet({ kind: "closed" })}
              className="hidden sm:inline-flex"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>

          {sheet.kind === "detail" && activeSheetReminder ? (
            <ReminderDetailPanel
              key={activeSheetReminder.id}
              reminder={activeSheetReminder}
              onEdit={() => setSheet({ kind: "edit", reminderId: activeSheetReminder.id })}
              onDeleted={() => setSheet({ kind: "closed" })}
              onStatusChanged={(item, nextStatus) => {
                setOptimisticStatuses((prev) => ({ ...prev, [item.id]: nextStatus }));
                showUndoToast({
                  reminderId: item.id,
                  title: item.title,
                  previousStatus: item.status,
                  appliedStatus: nextStatus,
                });
              }}
            />
          ) : null}

          {sheet.kind === "create" ? (
            <ReminderForm
              key="create-reminder"
              mode="create"
              initialDraft={{
                title: quickTitle,
                dueDate: quickDate,
                kind: "deadline",
              }}
              onSuccess={(createdId) => {
                setQuickTitle("");
                setQuickDate(getTomorrowLocalDate());
                setSheet({ kind: "detail", reminderId: createdId });
                router.refresh();
              }}
              onCancel={() => setSheet({ kind: "closed" })}
            />
          ) : null}

          {sheet.kind === "edit" && activeSheetReminder ? (
            <ReminderForm
              key={`edit-${activeSheetReminder.id}`}
              mode="edit"
              initialReminder={activeSheetReminder}
              onSuccess={(updatedId) => {
                setSheet({ kind: "detail", reminderId: updatedId });
                router.refresh();
              }}
              onCancel={() => setSheet({ kind: "detail", reminderId: activeSheetReminder.id })}
            />
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
