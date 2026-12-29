"use client";

import type * as React from "react";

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

const GROUP_TONE = {
  danger: "text-destructive",
  strong: "text-foreground",
  muted: "text-muted-foreground",
};

interface ReminderGroupProps {
  label: string;
  count: number;
  tone: keyof typeof GROUP_TONE;
  children: React.ReactNode;
}

/** A heading with a count above a card of reminder rows. */
function ReminderGroup({ label, count, tone, children }: ReminderGroupProps) {
  return (
    <section aria-label={label} className="space-y-2">
      <h2
        className={cn(
          "tabular-nums flex items-center gap-2 px-0.5 font-sans text-[13px] font-semibold",
          GROUP_TONE[tone],
        )}
      >
        {tone === "danger" ? (
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-accent-red" />
        ) : null}
        <span>
          {label} ({count})
        </span>
      </h2>
      <ul className={cn(cardSurfaceClass, "divide-y divide-border overflow-hidden")}>{children}</ul>
    </section>
  );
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
    <ReminderGroup label={t.reminders.groupOverdue} count={items.length} tone="danger">
      {items.map((item) => (
        <ReminderRow
          key={item.id}
          item={item}
          nowMs={nowMs}
          onToggleStatus={onToggleStatus}
          onOpenDetail={onOpenDetail}
        />
      ))}
    </ReminderGroup>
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
      <ReminderGroup
        label={formatIsoDate(selectedDayIso, locale)}
        count={dayMatchedEntries.length}
        tone="strong"
      >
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
      </ReminderGroup>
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
        <ReminderGroup key={group.id} label={group.label} count={group.items.length} tone="muted">
          {group.items.map((item) => (
            <ReminderRow
              key={item.id}
              item={item}
              nowMs={nowMs}
              onToggleStatus={onToggleStatus}
              onOpenDetail={onOpenDetail}
            />
          ))}
        </ReminderGroup>
      ))}
    </div>
  );
}
