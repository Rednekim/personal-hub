"use client";

import { Plus } from "lucide-react";
import dynamic from "next/dynamic";
import { useRef, useState, useSyncExternalStore } from "react";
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
  reminderMatchesCalendarDay,
} from "@/features/reminders/lib/calendar-strip";
import type { RemindersPageData, ReminderView } from "@/features/reminders/queries";
import { useLocale } from "@/lib/i18n/context";
import { useWorkspaceShortcuts } from "@/lib/use-workspace-shortcuts";
import { cn } from "@/lib/utils";

import { ReminderQuickTemplates } from "./reminder-quick-templates";
import { ReminderWeekStrip } from "./reminder-week-strip";
import { RemindersEmptyState } from "./reminders-empty-state";
import { RemindersSheet, type RemindersSheetState } from "./reminders-sheet";
import { type ReminderFilterTab, RemindersToolbar } from "./reminders-toolbar";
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
}

const EMPTY_SUBSCRIBE = () => () => {};

/** Unified Reminders workspace with above-the-fold overdue triage, 7-day calendar strip, and lazy overlays. */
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
  const [sheet, setSheet] = useState<RemindersSheetState>({ kind: "closed" });
  const [deliveryOpen, setDeliveryOpen] = useState(false);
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
            items={overdueItems}
            nowMs={nowMs}
            onToggleStatus={handleQuickToggleStatus}
            onOpenDetail={(id) => setSheet({ kind: "detail", reminderId: id })}
          />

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
            onTabChange={handleTabChange}
            onSearchQueryChange={setSearchQuery}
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
            next7Items={next7Items}
            laterItems={laterItems}
            normalizedQuery={normalizedQuery}
            nowMs={nowMs}
            onClearSelectedDay={() => setSelectedDayIso(null)}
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
          embedded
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
