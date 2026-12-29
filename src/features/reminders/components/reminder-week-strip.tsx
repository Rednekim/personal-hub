"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cardSurfaceClass } from "@/components/ui/card";
import type { WeekStripModel } from "@/features/reminders/lib/calendar-strip";
import { useLocale } from "@/lib/i18n/context";
import { useHydrated } from "@/lib/use-hydrated";
import { cn } from "@/lib/utils";

interface ReminderWeekStripProps {
  model: WeekStripModel;
  weekOffset: number;
  selectedDayIso: string | null;
  onSelectDay: (isoDate: string | null) => void;
  onChangeWeekOffset: (nextOffset: number) => void;
  onReset: () => void;
}

/** Navigable Monday-to-Sunday calendar strip distinguishing due dates (solid dot) from advance alerts (ring). */
export function ReminderWeekStrip({
  model,
  weekOffset,
  selectedDayIso,
  onSelectDay,
  onChangeWeekOffset,
  onReset,
}: ReminderWeekStripProps) {
  const { t } = useLocale();
  // Dates come from the server's UTC clock until hydration, so they are hidden until then.
  const isHydrated = useHydrated();
  const showReset = selectedDayIso !== null || weekOffset !== 0;

  return (
    <section
      aria-label={t.reminders.weekCalendarAria}
      className={cn(cardSurfaceClass, "space-y-2.5 p-3 sm:px-4 sm:py-3")}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex w-full items-center justify-between gap-1.5 sm:w-auto sm:justify-start">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={t.reminders.previousWeek}
            onClick={() => onChangeWeekOffset(weekOffset - 1)}
            className="min-h-11 min-w-11 shrink-0 sm:h-8 sm:min-h-8 sm:w-8 sm:min-w-8"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>

          <span className="tabular-nums min-w-[108px] text-center text-[13px] font-semibold text-foreground sm:min-w-[120px]">
            {isHydrated ? model.monthLabel : null}
          </span>

          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={t.reminders.nextWeek}
            onClick={() => onChangeWeekOffset(weekOffset + 1)}
            className="min-h-11 min-w-11 shrink-0 sm:h-8 sm:min-h-8 sm:w-8 sm:min-w-8"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        {model.nextScheduledWeekOffset !== null || showReset ? (
          <div className="flex w-full items-center justify-center gap-2 sm:w-auto sm:justify-end">
            {model.nextScheduledWeekOffset !== null ? (
              <button
                type="button"
                onClick={() => {
                  if (model.nextScheduledWeekOffset !== null) {
                    onChangeWeekOffset(model.nextScheduledWeekOffset);
                  }
                }}
                className="inline-flex min-h-11 items-center rounded-full border border-border bg-background px-2.5 text-[12px] font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-7"
              >
                {t.reminders.nextScheduledWeek}
              </button>
            ) : null}

            {showReset ? (
              <button
                type="button"
                onClick={onReset}
                className="inline-flex min-h-11 items-center rounded-md px-1.5 text-[12.5px] font-medium text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-7"
              >
                {t.reminders.showAllDays}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {model.days.map((day) => {
          const isSelected = selectedDayIso === day.isoDate;
          const showDueDot = day.hasDue;
          const showAlertRing = !day.hasDue && day.hasAlert;

          const indicatorClass = showDueDot
            ? isSelected
              ? "bg-primary-foreground"
              : day.hasUrgentDue
                ? "bg-accent-red"
                : "bg-primary"
            : showAlertRing
              ? isSelected
                ? "border-[1.5px] border-primary-foreground bg-transparent"
                : "border-[1.5px] border-primary bg-transparent"
              : "bg-transparent";

          const statusHint = showDueDot
            ? t.reminders.dayDueLegend
            : showAlertRing
              ? t.reminders.dayAlertLegend
              : "";

          return (
            <button
              key={day.isoDate}
              type="button"
              aria-pressed={isSelected}
              aria-label={[
                isHydrated ? `${day.weekdayShort} ${day.dayNumber}` : day.weekdayShort,
                statusHint,
              ]
                .filter(Boolean)
                .join(", ")}
              onClick={() => onSelectDay(isSelected ? null : day.isoDate)}
              className={cn(
                "flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-[var(--radius-sm)] px-1 py-1.5 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-9 sm:flex-row sm:gap-1.5 sm:px-2 sm:py-1.5",
                isSelected
                  ? "bg-primary text-primary-foreground"
                  : isHydrated && day.isToday
                    ? "bg-muted font-semibold text-foreground hover:bg-muted/80"
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
              )}
            >
              <span className="text-[11px] font-medium leading-none sm:text-[12px]">
                {day.weekdayShort}
              </span>
              <span
                className={cn(
                  "tabular-nums text-[13px] leading-none",
                  isSelected || (isHydrated && day.isToday) ? "font-semibold" : "font-medium",
                  !isHydrated && "invisible",
                )}
              >
                {isHydrated ? day.dayNumber : "00"}
              </span>
              <span
                aria-hidden="true"
                className={cn("h-1.5 w-1.5 shrink-0 rounded-full", indicatorClass)}
              />
            </button>
          );
        })}
      </div>
    </section>
  );
}
