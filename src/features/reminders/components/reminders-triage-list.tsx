"use client";

import { Button } from "@/components/ui/button";
import { cardSurfaceClass } from "@/components/ui/card";
import type { ReminderFilterTab } from "@/features/reminders/lib/view-params";
import type { ReminderView } from "@/features/reminders/queries";
import { formatIsoDate } from "@/lib/format";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

import { ReminderRow } from "./reminder-row";

export interface DayMatchedEntry {
  item: ReminderView;
  match: {
    matchesDue: boolean;
    matchingAlertIds: string[];
  };
}

interface OverdueRemindersSectionProps {
  items: ReminderView[];
  nowMs: number;
  onToggleStatus: (item: ReminderView) => void;
  onOpenDetail: (reminderId: string) => void;
}

/** Pinned above-the-fold overdue reminders section rendered directly under the workspace header. */
export function OverdueRemindersSection({
  items,
  nowMs,
  onToggleStatus,
  onOpenDetail,
}: OverdueRemindersSectionProps) {
  const { t } = useLocale();

  if (items.length === 0) {
    return null;
  }

  return (
    <section aria-label={t.reminders.groupOverdue} className="space-y-2">
      <div className="flex items-center justify-between px-0.5">
        <h2 className="flex items-center gap-2 font-sans text-[13px] font-semibold text-destructive">
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-accent-red" />
          <span>
            {t.reminders.groupOverdue} ({items.length})
          </span>
        </h2>
      </div>

      <ul className={cn(cardSurfaceClass, "divide-y divide-border overflow-hidden")}>
        {items.map((item) => (
          <ReminderRow
            key={item.id}
            item={item}
            nowMs={nowMs}
            onToggleStatus={onToggleStatus}
            onOpenDetail={onOpenDetail}
          />
        ))}
      </ul>
    </section>
  );
}

interface RemindersTriageListProps {
  filterTab: ReminderFilterTab;
  selectedDayIso: string | null;
  dayMatchedEntries: DayMatchedEntry[] | null;
  baseFilteredReminders: ReminderView[];
  next7Items: ReminderView[];
  laterItems: ReminderView[];
  normalizedQuery: string;
  nowMs: number;
  onClearSelectedDay: () => void;
  onToggleStatus: (item: ReminderView) => void;
  onOpenDetail: (reminderId: string) => void;
}

/** Renders the selected day, the search matches, or the Next-7-Days, Later, and Completed groups. */
export function RemindersTriageList({
  filterTab,
  selectedDayIso,
  dayMatchedEntries,
  baseFilteredReminders,
  next7Items,
  laterItems,
  normalizedQuery,
  nowMs,
  onClearSelectedDay,
  onToggleStatus,
  onOpenDetail,
}: RemindersTriageListProps) {
  const { locale, t } = useLocale();

  if (selectedDayIso && dayMatchedEntries) {
    if (dayMatchedEntries.length === 0) {
      return (
        <section
          aria-label={formatIsoDate(selectedDayIso, locale)}
          className={cn(cardSurfaceClass, "flex flex-col items-center gap-3 px-6 py-8 text-center")}
        >
          <p className="text-[14.5px] text-muted-foreground">{t.reminders.emptyDay}</p>
          <Button type="button" variant="outline" size="sm" touch onClick={onClearSelectedDay}>
            {t.reminders.showAllDays}
          </Button>
        </section>
      );
    }

    return (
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
              onToggleStatus={onToggleStatus}
              onOpenDetail={onOpenDetail}
            />
          ))}
        </ul>
      </section>
    );
  }

  if (baseFilteredReminders.length === 0) {
    return (
      <section
        aria-label={t.reminders.title}
        className={cn(cardSurfaceClass, "px-6 py-10 text-center text-[15px] text-muted-foreground")}
      >
        {normalizedQuery
          ? t.reminders.emptySearch
          : filterTab === "completed"
            ? t.reminders.emptyCompleted
            : t.reminders.emptyList}
      </section>
    );
  }

  const lowerGroups = normalizedQuery
    ? [{ id: "matches", label: t.reminders.groupMatches, items: baseFilteredReminders }]
    : filterTab === "completed"
      ? [
          {
            id: "completed",
            label: t.reminders.groupCompleted,
            items: baseFilteredReminders,
          },
        ]
      : [
          {
            id: "next7",
            label: t.reminders.groupNext7Days,
            items: next7Items,
          },
          {
            id: "later",
            label: t.reminders.groupLater,
            items: laterItems,
          },
        ].filter((group) => group.items.length > 0);

  if (lowerGroups.length === 0) {
    return null;
  }

  return (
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
                onToggleStatus={onToggleStatus}
                onOpenDetail={onOpenDetail}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
