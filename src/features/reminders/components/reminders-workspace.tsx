"use client";

import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  ChevronDown,
  ChevronUp,
  Plus,
  Search,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cardSurfaceClass } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { createReminderAction, toggleReminderStatusAction } from "@/features/reminders/actions";
import {
  buildWeekStripDays,
  reminderMatchesCalendarDay,
} from "@/features/reminders/lib/calendar-strip";
import type { RemindersPageData, ReminderView } from "@/features/reminders/queries";
import { getLocalIsoDateOffset } from "@/lib/date";
import { formatIsoDate } from "@/lib/format";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

import { NotificationCenter } from "./notification-center";
import { ReminderDetailPanel } from "./reminder-detail-panel";
import { localDateTimeToUtcParts, ReminderForm } from "./reminder-form";
import { type ReminderDraftPreset, ReminderQuickTemplates } from "./reminder-quick-templates";
import { ReminderRow } from "./reminder-row";
import { ReminderWeekStrip } from "./reminder-week-strip";

interface RemindersWorkspaceProps {
  data: RemindersPageData;
}

type ReminderFilterTab = "all" | "deadline" | "one_off" | "completed";
type SheetState =
  | { kind: "closed" }
  | { kind: "detail"; reminderId: string }
  | { kind: "create"; draft?: Partial<ReminderDraftPreset> }
  | { kind: "edit"; reminderId: string };

const EMPTY_SUBSCRIBE = () => () => {};

/** Unified Reminders workspace with above-the-fold overdue triage, 7-day calendar strip, presets, and timeline sheet. */
export function RemindersWorkspace({ data }: RemindersWorkspaceProps) {
  const { locale, t } = useLocale();
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement | null>(null);
  const deliverySectionRef = useRef<HTMLDivElement | null>(null);
  const isHydrated = useSyncExternalStore(
    EMPTY_SUBSCRIBE,
    () => true,
    () => false,
  );

  const [filterTab, setFilterTab] = useState<ReminderFilterTab>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedDayIso, setSelectedDayIso] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetState>({ kind: "closed" });
  const [deliveryOpen, setDeliveryOpen] = useState(false);

  const [emptyQuickTitle, setEmptyQuickTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [optimisticStatuses, setOptimisticStatuses] = useState<
    Record<string, "active" | "completed">
  >({});
  const [nowMs] = useState(() => Date.now());

  const reminders: ReminderView[] = data.reminders.map((item) => {
    const override = optimisticStatuses[item.id];
    return override ? { ...item, status: override } : item;
  });

  const activeReminders = reminders.filter((item) => item.status === "active");
  const completedReminders = reminders.filter((item) => item.status === "completed");
  const overdueCount = activeReminders.filter(
    (item) => new Date(item.dueAt).getTime() < nowMs,
  ).length;

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey || sheet.kind !== "closed") {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key === "/" && reminders.length > 0) {
        event.preventDefault();
        if (searchInputRef.current && searchInputRef.current.offsetParent !== null) {
          searchInputRef.current.focus();
        } else {
          setMobileSearchOpen(true);
          requestAnimationFrame(() => mobileSearchInputRef.current?.focus());
        }
      } else if (event.key.toLowerCase() === "n") {
        event.preventDefault();
        setSheet({ kind: "create" });
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [reminders.length, sheet.kind]);

  const counts = {
    all: activeReminders.length,
    deadline: activeReminders.filter((item) => item.kind === "deadline").length,
    one_off: activeReminders.filter((item) => item.kind === "one_off").length,
    completed: completedReminders.length,
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const baseFilteredReminders = reminders.filter((item) => {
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

  const weekModel = buildWeekStripDays({
    reference: new Date(nowMs),
    weekOffset,
    reminders: isHydrated && filterTab !== "completed" ? baseFilteredReminders : [],
    locale,
  });

  const dayMatchedEntries = selectedDayIso
    ? baseFilteredReminders
        .map((item) => ({
          item,
          match: reminderMatchesCalendarDay(item, selectedDayIso),
        }))
        .filter((entry) => entry.match.matchesDue || entry.match.matchingAlertIds.length > 0)
    : null;

  const sevenDaysMs = nowMs + 7 * 24 * 60 * 60 * 1000;
  const overdueItems =
    filterTab === "completed" || selectedDayIso !== null
      ? []
      : baseFilteredReminders.filter((item) => new Date(item.dueAt).getTime() < nowMs);
  const next7Items =
    filterTab === "completed" || selectedDayIso !== null
      ? []
      : baseFilteredReminders.filter((item) => {
          const dueMs = new Date(item.dueAt).getTime();
          return dueMs >= nowMs && dueMs <= sevenDaysMs;
        });
  const laterItems =
    filterTab === "completed" || selectedDayIso !== null
      ? []
      : baseFilteredReminders.filter((item) => new Date(item.dueAt).getTime() > sevenDaysMs);

  const pinOverdueAboveStrip =
    overdueItems.length > 0 && filterTab !== "completed" && selectedDayIso === null;

  const lowerGroups =
    filterTab === "completed"
      ? [
          {
            id: "completed",
            label: t.reminders.groupCompleted,
            urgent: false,
            items: baseFilteredReminders,
          },
        ]
      : [
          {
            id: "next7",
            label: t.reminders.groupNext7Days,
            urgent: false,
            items: next7Items,
          },
          {
            id: "later",
            label: t.reminders.groupLater,
            urgent: false,
            items: laterItems,
          },
        ].filter((group) => group.items.length > 0);

  const activeSheetReminder =
    sheet.kind === "detail" || sheet.kind === "edit"
      ? (reminders.find((item) => item.id === sheet.reminderId) ?? null)
      : null;

  function handleTabChange(nextTab: ReminderFilterTab) {
    setFilterTab(nextTab);
    if (nextTab === "completed") {
      setSelectedDayIso(null);
    }
  }

  async function revertStatus(reminderId: string, previousStatus: "active" | "completed") {
    const appliedStatus = previousStatus === "completed" ? "active" : "completed";
    setOptimisticStatuses((prev) => ({ ...prev, [reminderId]: previousStatus }));
    try {
      const result = await toggleReminderStatusAction({
        id: reminderId,
        status: previousStatus,
      });
      if (!result.ok) {
        setOptimisticStatuses((prev) => ({ ...prev, [reminderId]: appliedStatus }));
        setError(result.error);
        toast.error(result.error);
      }
    } catch {
      setOptimisticStatuses((prev) => ({ ...prev, [reminderId]: appliedStatus }));
      const message = "Could not undo status change. Please try again.";
      setError(message);
      toast.error(message);
    }
  }

  function showStatusToast(
    reminderId: string,
    title: string,
    previousStatus: "active" | "completed",
    appliedStatus: "active" | "completed",
  ) {
    const label =
      appliedStatus === "completed" ? t.reminders.markedDoneToast : t.reminders.reopenedToast;
    toast.success(`${label}: ${title}`, {
      duration: 5500,
      action: {
        label: t.reminders.undo,
        onClick: () => {
          void revertStatus(reminderId, previousStatus);
        },
      },
    });
  }

  async function handleQuickToggleStatus(item: ReminderView) {
    const previousStatus = item.status;
    const nextStatus = previousStatus === "completed" ? "active" : "completed";

    setError(null);
    setOptimisticStatuses((prev) => ({ ...prev, [item.id]: nextStatus }));
    showStatusToast(item.id, item.title, previousStatus, nextStatus);

    try {
      const result = await toggleReminderStatusAction({ id: item.id, status: nextStatus });
      if (!result.ok) {
        setOptimisticStatuses((prev) => {
          const next = { ...prev };
          delete next[item.id];
          return next;
        });
        setError(result.error);
        toast.error(result.error);
      }
    } catch {
      setOptimisticStatuses((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      const message = "Could not update reminder status. Please try again.";
      setError(message);
      toast.error(message);
    }
  }

  async function handleEmptyQuickAdd(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = emptyQuickTitle.trim();
    if (trimmed.length < 2) {
      setSheet({ kind: "create" });
      return;
    }

    setError(null);
    setBusy(true);
    try {
      const tomorrow = getLocalIsoDateOffset(1);
      const utcParts = localDateTimeToUtcParts(tomorrow, "09:00");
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
      if (!result.ok) {
        setError(result.error);
        toast.error(result.error);
        return;
      }

      setEmptyQuickTitle("");
      toast.success(`${t.reminders.toastCreated}: ${trimmed}`);
    } catch {
      const message = "Could not save reminder. Please try again.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  const deviceUnit =
    data.pushSubscriptionCount === 1 ? t.reminders.deviceSingular : t.reminders.devicePlural;
  const deliverySummaryText = `${t.reminders.channelEmailLabel} ${
    data.deliveryCapabilities.emailLive ? t.reminders.emailLive : t.reminders.emailPreview
  } · ${
    data.pushSubscriptionCount > 0
      ? `${t.reminders.pushOn} (${data.pushSubscriptionCount} ${deviceUnit})`
      : `${t.reminders.pushOff} (0 ${t.reminders.devicePlural})`
  }`;
  const showDeliverySetupNotice =
    activeReminders.some((item) => item.notifyPush) &&
    data.pushSubscriptionCount === 0 &&
    !data.deliveryCapabilities.emailLive;

  return (
    <div className={cn("space-y-4 sm:space-y-5", reminders.length > 0 && "pb-16 lg:pb-0")}>
      {/* Header matching /expenses layout */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold tracking-[-0.03em] sm:text-3xl">{t.reminders.title}</h1>
          <Badge variant="muted" size="sm">
            {activeReminders.length} {t.reminders.activeSummary}
          </Badge>
          {overdueCount > 0 ? (
            <Badge variant="danger" size="sm">
              {overdueCount} {t.reminders.overdueSummary}
            </Badge>
          ) : null}
        </div>

        {reminders.length > 0 ? (
          <Button
            type="button"
            onClick={() => setSheet({ kind: "create" })}
            className="hidden lg:inline-flex"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t.reminders.newReminder}</span>
          </Button>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="text-[14px] font-medium text-destructive">
          {error}
        </p>
      ) : null}

      {showDeliverySetupNotice ? (
        <div
          className={cn(
            cardSurfaceClass,
            "flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[13px]",
          )}
        >
          <span className="text-muted-foreground">{t.reminders.deliverySetupNotice}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setDeliveryOpen(true);
              requestAnimationFrame(() => {
                deliverySectionRef.current?.scrollIntoView({
                  behavior: "smooth",
                  block: "nearest",
                });
              });
            }}
          >
            {t.reminders.deliverySetupAction}
          </Button>
        </div>
      ) : null}

      {reminders.length === 0 ? (
        <div className="space-y-4">
          {/* Guided empty state card */}
          <section
            aria-label={t.reminders.emptyZeroTitle}
            className={cn(
              cardSurfaceClass,
              "flex flex-col items-center justify-center gap-4 px-6 py-10 text-center sm:py-12",
            )}
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-foreground">
              <BellRing className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h2 className="text-xl font-semibold tracking-[-0.02em]">
                {t.reminders.emptyZeroTitle}
              </h2>
              <p className="max-w-md text-[15px] text-muted-foreground">
                {t.reminders.emptyZeroBody}
              </p>
            </div>
            <Button
              type="button"
              onClick={() => setSheet({ kind: "create" })}
              className="min-h-11 px-5 sm:min-h-9"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{t.reminders.newReminder}</span>
            </Button>
            <ReminderQuickTemplates
              compact
              onSelectPreset={(preset) => setSheet({ kind: "create", draft: preset })}
              className="justify-center pt-1"
            />
          </section>

          {/* Lightweight 1-line quick-add for tomorrow */}
          <form onSubmit={handleEmptyQuickAdd} className={cn(cardSurfaceClass, "space-y-2.5 p-4")}>
            <label
              htmlFor="empty-quick-add-input"
              className="block text-[13px] font-medium text-muted-foreground"
            >
              {t.reminders.quickAddTomorrowHeading}
            </label>
            <div className="flex items-center gap-2">
              <Input
                id="empty-quick-add-input"
                type="text"
                shape="pill"
                controlSize="lg"
                value={emptyQuickTitle}
                onChange={(event) => setEmptyQuickTitle(event.target.value)}
                placeholder={t.reminders.quickAddTomorrowPlaceholder}
                className="min-w-0 flex-1 px-4"
              />
              <Button
                type="submit"
                size="icon"
                disabled={busy}
                aria-label={t.reminders.quickAddTomorrowSubmit}
                className="h-11 w-11 shrink-0"
              >
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </form>
        </div>
      ) : (
        <>
          {/* Pin Overdue directly below the header so urgent items never fall below the fold */}
          {pinOverdueAboveStrip ? (
            <section aria-label={t.reminders.groupOverdue} className="space-y-2">
              <div className="flex items-center justify-between px-0.5">
                <h2 className="flex items-center gap-2 font-sans text-[13px] font-semibold text-destructive">
                  <span aria-hidden="true" className="h-2 w-2 rounded-full bg-accent-red" />
                  <span>
                    {t.reminders.groupOverdue} ({overdueItems.length})
                  </span>
                </h2>
              </div>

              <ul className={cn(cardSurfaceClass, "divide-y divide-border overflow-hidden")}>
                {overdueItems.map((item) => (
                  <ReminderRow
                    key={item.id}
                    item={item}
                    nowMs={nowMs}
                    onToggleStatus={handleQuickToggleStatus}
                    onOpenDetail={(id) => setSheet({ kind: "detail", reminderId: id })}
                  />
                ))}
              </ul>
            </section>
          ) : null}

          {/* Navigable 7-day calendar strip (hidden on Completed tab) */}
          {filterTab !== "completed" ? (
            <ReminderWeekStrip
              model={weekModel}
              weekOffset={weekOffset}
              selectedDayIso={selectedDayIso}
              onSelectDay={setSelectedDayIso}
              onChangeWeekOffset={(nextOffset) => {
                setWeekOffset(nextOffset);
                setSelectedDayIso(null);
              }}
              onReset={() => {
                setWeekOffset(0);
                setSelectedDayIso(null);
              }}
            />
          ) : null}

          {/* Compact quick-start template pills */}
          <ReminderQuickTemplates
            onSelectPreset={(preset) => setSheet({ kind: "create", draft: preset })}
          />

          {/* Responsive filter tabs and search */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1 sm:flex-initial">
                <SegmentedControl
                  ariaLabel={t.reminders.title}
                  value={filterTab}
                  options={[
                    { value: "all", label: t.reminders.tabAllActive, count: counts.all },
                    { value: "deadline", label: t.reminders.tabDeadlines, count: counts.deadline },
                    { value: "one_off", label: t.reminders.tabOneOff, count: counts.one_off },
                    {
                      value: "completed",
                      label: t.reminders.tabCompleted,
                      count: counts.completed,
                    },
                  ]}
                  onChange={handleTabChange}
                  size="responsive"
                />
              </div>

              {/* Mobile search icon toggle */}
              <Button
                type="button"
                variant={mobileSearchOpen || searchQuery ? "secondary" : "outline"}
                size="icon"
                aria-label={t.reminders.openSearch}
                aria-expanded={mobileSearchOpen || Boolean(searchQuery)}
                onClick={() => {
                  setMobileSearchOpen((prev) => {
                    const next = !prev;
                    if (next) {
                      requestAnimationFrame(() => mobileSearchInputRef.current?.focus());
                    }
                    return next;
                  });
                }}
                className="min-h-11 min-w-11 shrink-0 sm:hidden"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
              </Button>

              {/* Desktop inline search */}
              <div className="relative hidden w-56 sm:block">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  ref={searchInputRef}
                  type="search"
                  shape="pill"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder={t.reminders.searchPlaceholder}
                  aria-label={t.reminders.searchPlaceholder}
                  className="w-full pl-9 text-[13px]"
                />
              </div>
            </div>

            {mobileSearchOpen || searchQuery ? (
              <div className="relative sm:hidden">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  ref={mobileSearchInputRef}
                  type="search"
                  shape="pill"
                  controlSize="lg"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder={t.reminders.searchPlaceholder}
                  aria-label={t.reminders.searchPlaceholder}
                  className="w-full pl-9 pr-10 text-[14px]"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    aria-label={t.reminders.clearSearch}
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Selected day view or grouped triage view */}
          {selectedDayIso && dayMatchedEntries ? (
            dayMatchedEntries.length === 0 ? (
              <section
                aria-label={formatIsoDate(selectedDayIso, locale)}
                className={cn(
                  cardSurfaceClass,
                  "flex flex-col items-center gap-3 px-6 py-8 text-center",
                )}
              >
                <p className="text-[14.5px] text-muted-foreground">{t.reminders.emptyDay}</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedDayIso(null)}
                >
                  {t.reminders.showAllDays}
                </Button>
              </section>
            ) : (
              <section aria-label={formatIsoDate(selectedDayIso, locale)} className="space-y-2">
                <div className="flex items-center justify-between px-0.5">
                  <h2 className="tabular-nums font-sans text-[13px] font-semibold text-foreground">
                    {formatIsoDate(selectedDayIso, locale)} ({dayMatchedEntries.length})
                  </h2>
                </div>
                <ul className={cn(cardSurfaceClass, "divide-y divide-border overflow-hidden")}>
                  {dayMatchedEntries.map(({ item, match }) => (
                    <ReminderRow
                      key={item.id}
                      item={item}
                      nowMs={nowMs}
                      selectedDayIso={selectedDayIso}
                      matchesDue={match.matchesDue}
                      matchingAlertIds={match.matchingAlertIds}
                      onToggleStatus={handleQuickToggleStatus}
                      onOpenDetail={(id) => setSheet({ kind: "detail", reminderId: id })}
                    />
                  ))}
                </ul>
              </section>
            )
          ) : baseFilteredReminders.length === 0 ? (
            <section
              aria-label={t.reminders.title}
              className={cn(
                cardSurfaceClass,
                "px-6 py-10 text-center text-[15px] text-muted-foreground",
              )}
            >
              {normalizedQuery
                ? t.reminders.emptySearch
                : filterTab === "completed"
                  ? t.reminders.emptyCompleted
                  : t.reminders.emptyList}
            </section>
          ) : lowerGroups.length > 0 ? (
            <div className="space-y-4">
              {lowerGroups.map((group) => (
                <section key={group.id} aria-label={group.label} className="space-y-2">
                  <div className="flex items-center justify-between px-0.5">
                    <h2 className="font-sans text-[13px] font-semibold text-muted-foreground">
                      {group.label} ({group.items.length})
                    </h2>
                  </div>

                  <ul className={cn(cardSurfaceClass, "divide-y divide-border overflow-hidden")}>
                    {group.items.map((item) => (
                      <ReminderRow
                        key={item.id}
                        item={item}
                        nowMs={nowMs}
                        onToggleStatus={handleQuickToggleStatus}
                        onOpenDetail={(id) => setSheet({ kind: "detail", reminderId: id })}
                      />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          ) : null}
        </>
      )}

      {/* Collapsed single-line delivery strip */}
      <div ref={deliverySectionRef} className={cn(cardSurfaceClass, "overflow-hidden")}>
        <button
          type="button"
          aria-expanded={deliveryOpen}
          onClick={() => setDeliveryOpen((prev) => !prev)}
          className="flex min-h-[44px] w-full flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-left text-[13px] text-muted-foreground transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="tabular-nums">
            <strong className="font-medium text-foreground">
              {t.reminders.deliveryChannelsHeading}:
            </strong>{" "}
            {deliverySummaryText}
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
            pushSubscriptionEndpoints={data.pushSubscriptionEndpoints}
            capabilities={data.deliveryCapabilities}
            embedded
          />
        ) : null}
      </div>

      {/* Mobile thumb-zone floating New reminder button */}
      {reminders.length > 0 ? (
        <Button
          type="button"
          onClick={() => setSheet({ kind: "create" })}
          className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 z-30 min-h-11 px-4 shadow-md lg:hidden"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>{t.reminders.newReminder}</span>
        </Button>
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
        <SheetContent
          onOpenAutoFocus={(event) => {
            if (sheet.kind === "create") {
              event.preventDefault();
              document.getElementById("sheet-reminder-title")?.focus();
            }
          }}
        >
          <div className="flex items-center justify-between border-b border-border px-4 py-3 sm:px-6">
            <button
              type="button"
              onClick={() => setSheet({ kind: "closed" })}
              className="inline-flex min-h-11 items-center gap-1.5 text-[14px] font-medium text-muted-foreground hover:text-foreground sm:hidden"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>{t.reminders.backToReminders}</span>
            </button>

            <SheetTitle className="sr-only sm:not-sr-only sm:text-[15px] sm:font-semibold">
              {sheet.kind === "create"
                ? t.reminders.createTitle
                : sheet.kind === "edit"
                  ? t.reminders.editTitle
                  : t.reminders.detailTitle}
            </SheetTitle>
            <SheetDescription className="sr-only">
              {sheet.kind === "create"
                ? t.reminders.createDescription
                : sheet.kind === "edit"
                  ? (activeSheetReminder?.title ?? t.reminders.editDescription)
                  : activeSheetReminder
                    ? `${activeSheetReminder.title} (${
                        activeSheetReminder.kind === "deadline"
                          ? t.reminders.kindDeadline
                          : t.reminders.kindOneOff
                      })`
                    : t.reminders.detailDescription}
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
                showStatusToast(item.id, item.title, item.status, nextStatus);
              }}
            />
          ) : null}

          {sheet.kind === "create" ? (
            <ReminderForm
              key={`create-${sheet.draft?.templateId ?? "blank"}`}
              mode="create"
              initialDraft={sheet.draft}
              deliveryCapabilities={data.deliveryCapabilities}
              pushSubscriptionCount={data.pushSubscriptionCount}
              onSuccess={(createdId) => {
                setSheet({ kind: "detail", reminderId: createdId });
              }}
              onCancel={() => setSheet({ kind: "closed" })}
            />
          ) : null}

          {sheet.kind === "edit" && activeSheetReminder ? (
            <ReminderForm
              key={`edit-${activeSheetReminder.id}`}
              mode="edit"
              initialReminder={activeSheetReminder}
              deliveryCapabilities={data.deliveryCapabilities}
              pushSubscriptionCount={data.pushSubscriptionCount}
              onSuccess={(updatedId) => {
                setSheet({ kind: "detail", reminderId: updatedId });
              }}
              onCancel={() => setSheet({ kind: "detail", reminderId: activeSheetReminder.id })}
            />
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
