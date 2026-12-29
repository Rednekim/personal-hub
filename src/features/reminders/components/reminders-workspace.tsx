"use client";

import { Plus } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { MobileFab } from "@/components/layout/mobile-fab";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cardSurfaceClass } from "@/components/ui/card";
import { CollapsibleStrip } from "@/components/ui/collapsible-strip";
import { FormError } from "@/components/ui/form-field";
import { Skeleton } from "@/components/ui/skeleton";
import { toggleReminderStatusAction } from "@/features/reminders/actions";
import {
  buildWeekStripDays,
  getWeekOffsetOfDay,
  reminderMatchesCalendarDay,
} from "@/features/reminders/lib/calendar-strip";
import { groupReminders } from "@/features/reminders/lib/group-reminders";
import {
  parseReminderViewParams,
  type ReminderFilterTab,
} from "@/features/reminders/lib/view-params";
import type { RemindersPageData, ReminderView } from "@/features/reminders/queries";
import { useLocale } from "@/lib/i18n/context";
import { useHydrated } from "@/lib/use-hydrated";
import { useNow } from "@/lib/use-now";
import { useWorkspaceShortcuts } from "@/lib/use-workspace-shortcuts";
import { cn } from "@/lib/utils";

import { ReminderQuickTemplates } from "./reminder-quick-templates";
import { ReminderWeekStrip } from "./reminder-week-strip";
import { RemindersEmptyState } from "./reminders-empty-state";
import { RemindersSheet, type RemindersSheetState } from "./reminders-sheet";
import { RemindersToolbar } from "./reminders-toolbar";
import { OverdueRemindersSection, RemindersTriageList } from "./reminders-triage-list";

const NotificationCenter = dynamic(
  () => import("./notification-center").then((m) => m.NotificationCenter),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-3 border-t border-border p-4 sm:p-5" aria-busy="true">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    ),
  },
);

interface RemindersWorkspaceProps {
  data: RemindersPageData;
  initialNowMs: number;
}

/** Changes the view params in place. Next.js passes them to `useSearchParams` without a request. */
function writeViewParams(updates: Partial<Record<"filter" | "day" | "q", string | null>>) {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(updates)) {
    if (value) {
      url.searchParams.set(key, value);
    } else {
      url.searchParams.delete(key);
    }
  }
  window.history.replaceState(null, "", url);
}

function selectDay(day: string | null) {
  writeViewParams({ day });
}

/** The completed list has no week strip, so switching to it clears the selected day. */
function selectFilter(filter: ReminderFilterTab) {
  writeViewParams({
    filter: filter === "all" ? null : filter,
    ...(filter === "completed" && { day: null }),
  });
}

/** Unified Reminders workspace with above-the-fold overdue triage, 7-day calendar strip, and lazy overlays. */
export function RemindersWorkspace({ data, initialNowMs }: RemindersWorkspaceProps) {
  const { locale, t } = useLocale();
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement | null>(null);
  const deliverySectionRef = useRef<HTMLDivElement | null>(null);
  const isHydrated = useHydrated();
  const router = useRouter();

  // The filter, day and search live in the URL, so that a reload keeps them.
  const view = parseReminderViewParams(useSearchParams());
  const { filter: filterTab } = view;
  // A day's reminders depend on the browser's time zone, so the server renders the whole list.
  const selectedDayIso = isHydrated ? view.day : null;
  // The input needs its own state: the URL reaches React a moment after each keystroke.
  const [searchQuery, setSearchQuery] = useState(view.q);
  const [prevUrlQuery, setPrevUrlQuery] = useState(view.q);
  /** The search this input last wrote. Its arrival must not undo what was typed since. */
  const [writtenQuery, setWrittenQuery] = useState<string | null>(null);
  if (prevUrlQuery !== view.q) {
    setPrevUrlQuery(view.q);
    setWrittenQuery(null);
    if (view.q !== writtenQuery) {
      setSearchQuery(view.q);
    }
  }

  const [mobileSearchOpen, setMobileSearchOpen] = useState(Boolean(view.q));
  const [weekOffset, setWeekOffset] = useState(() =>
    view.day ? getWeekOffsetOfDay(new Date(initialNowMs), view.day) : 0,
  );
  const [sheet, setSheet] = useState<RemindersSheetState>({ kind: "closed" });
  const [deliveryOpen, setDeliveryOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [optimisticStatuses, setOptimisticStatuses] = useState<
    Record<string, "active" | "completed">
  >({});
  const nowMs = useNow(initialNowMs, () => {
    // Drop local overrides so changes made on another device can show.
    setOptimisticStatuses({});
    router.refresh();
  });

  // Not on each keystroke: Safari throws after 100 history writes in 10 seconds.
  useEffect(() => {
    if (searchQuery === view.q) {
      return;
    }
    const timer = setTimeout(() => {
      setWrittenQuery(searchQuery);
      writeViewParams({ q: searchQuery });
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery, view.q]);

  /**
   * Writes at once when the input loses focus, as it does on a click on a link. A write that
   * lands after the click would cancel that navigation.
   */
  function flushSearchQuery() {
    if (searchQuery !== view.q) {
      setWrittenQuery(searchQuery);
      writeViewParams({ q: searchQuery });
    }
  }

  const reminders: ReminderView[] = data.reminders.map((item) => {
    const override = optimisticStatuses[item.id];
    return override ? { ...item, status: override } : item;
  });

  const activeReminders = reminders.filter((item) => item.status === "active");
  const completedReminders = reminders.filter((item) => item.status === "completed");
  const overdueCount = activeReminders.filter(
    (item) => new Date(item.dueAt).getTime() < nowMs,
  ).length;

  useWorkspaceShortcuts({
    disabled: sheet.kind !== "closed",
    canSearch: reminders.length > 0,
    onSearch: () => {
      if (searchInputRef.current && searchInputRef.current.offsetParent !== null) {
        searchInputRef.current.focus();
      } else {
        setMobileSearchOpen(true);
        requestAnimationFrame(() => mobileSearchInputRef.current?.focus());
      }
    },
    onCreate: () => setSheet({ kind: "create" }),
  });

  const counts: Record<ReminderFilterTab, number> = {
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

  // A search lists every match together, so nothing is pinned or grouped by date then.
  const grouped = groupReminders(
    filterTab === "completed" || selectedDayIso !== null || normalizedQuery
      ? []
      : baseFilteredReminders,
    nowMs,
  );

  const activeSheetReminder =
    sheet.kind === "detail" || sheet.kind === "edit"
      ? (reminders.find((item) => item.id === sheet.reminderId) ?? null)
      : null;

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
      const message = t.reminders.undoStatusError;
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
      const message = t.reminders.updateStatusError;
      setError(message);
      toast.error(message);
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
            title={`${t.reminders.newReminder} (N)`}
            className="hidden lg:inline-flex"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t.reminders.newReminder}</span>
          </Button>
        ) : null}
      </div>

      <FormError message={error} />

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
            touch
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
        <RemindersEmptyState
          onCreateBlank={() => setSheet({ kind: "create" })}
          onSelectPreset={(preset) => setSheet({ kind: "create", draft: preset })}
          onError={setError}
        />
      ) : (
        <>
          <OverdueRemindersSection
            items={grouped.overdue}
            nowMs={nowMs}
            onToggleStatus={handleQuickToggleStatus}
            onOpenDetail={(id) => setSheet({ kind: "detail", reminderId: id })}
          />

          {filterTab !== "completed" ? (
            <ReminderWeekStrip
              model={weekModel}
              weekOffset={weekOffset}
              selectedDayIso={selectedDayIso}
              onSelectDay={selectDay}
              onChangeWeekOffset={(nextOffset) => {
                setWeekOffset(nextOffset);
                selectDay(null);
              }}
              onReset={() => {
                setWeekOffset(0);
                selectDay(null);
              }}
            />
          ) : null}

          <ReminderQuickTemplates
            onSelectPreset={(preset) => setSheet({ kind: "create", draft: preset })}
          />

          <RemindersToolbar
            filterTab={filterTab}
            counts={counts}
            searchQuery={searchQuery}
            mobileSearchOpen={mobileSearchOpen}
            searchInputRef={searchInputRef}
            mobileSearchInputRef={mobileSearchInputRef}
            onTabChange={selectFilter}
            onSearchQueryChange={setSearchQuery}
            onSearchBlur={flushSearchQuery}
            onToggleMobileSearch={() => {
              setMobileSearchOpen((prev) => {
                const next = !prev;
                if (next) {
                  requestAnimationFrame(() => mobileSearchInputRef.current?.focus());
                }
                return next;
              });
            }}
          />

          <RemindersTriageList
            filterTab={filterTab}
            selectedDayIso={selectedDayIso}
            dayMatchedEntries={dayMatchedEntries}
            baseFilteredReminders={baseFilteredReminders}
            next7Items={grouped.next7}
            laterItems={grouped.later}
            normalizedQuery={normalizedQuery}
            nowMs={nowMs}
            onClearSelectedDay={() => selectDay(null)}
            onToggleStatus={handleQuickToggleStatus}
            onOpenDetail={(id) => setSheet({ kind: "detail", reminderId: id })}
          />
        </>
      )}

      <CollapsibleStrip
        open={deliveryOpen}
        onOpenChange={setDeliveryOpen}
        containerRef={deliverySectionRef}
        toggleLabel={t.reminders.deliverySettingsLog}
        summary={
          <>
            <strong className="font-medium text-foreground">
              {t.reminders.deliveryChannelsHeading}:
            </strong>{" "}
            {deliverySummaryText}
          </>
        }
      >
        <NotificationCenter
          logs={data.notificationLogs}
          pushSubscriptionCount={data.pushSubscriptionCount}
          pushSubscriptionEndpoints={data.pushSubscriptionEndpoints}
          capabilities={data.deliveryCapabilities}
        />
      </CollapsibleStrip>

      {reminders.length > 0 ? (
        <MobileFab
          label={t.reminders.newReminder}
          icon={<Plus className="h-4 w-4" aria-hidden="true" />}
          onClick={() => setSheet({ kind: "create" })}
        />
      ) : null}

      <RemindersSheet
        sheet={sheet}
        activeReminder={activeSheetReminder}
        deliveryCapabilities={data.deliveryCapabilities}
        pushSubscriptionCount={data.pushSubscriptionCount}
        onSheetChange={setSheet}
        onStatusChanged={(item, nextStatus) => {
          setOptimisticStatuses((prev) => ({ ...prev, [item.id]: nextStatus }));
          showStatusToast(item.id, item.title, item.status, nextStatus);
        }}
      />
    </div>
  );
}
