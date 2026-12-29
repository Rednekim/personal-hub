"use client";

import { Search, X } from "lucide-react";
import type * as React from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchShortcutHint } from "@/components/ui/search-shortcut-hint";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { ReminderFilterTab } from "@/features/reminders/lib/view-params";
import { useLocale } from "@/lib/i18n/context";

interface RemindersToolbarProps {
  filterTab: ReminderFilterTab;
  counts: Record<ReminderFilterTab, number>;
  searchQuery: string;
  mobileSearchOpen: boolean;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  mobileSearchInputRef: React.RefObject<HTMLInputElement | null>;
  onTabChange: (nextTab: ReminderFilterTab) => void;
  onSearchQueryChange: (nextQuery: string) => void;
  onSearchBlur: () => void;
  onToggleMobileSearch: () => void;
}

/** Filter tab segmented control with responsive desktop inline and mobile expandable search. */
export function RemindersToolbar({
  filterTab,
  counts,
  searchQuery,
  mobileSearchOpen,
  searchInputRef,
  mobileSearchInputRef,
  onTabChange,
  onSearchQueryChange,
  onSearchBlur,
  onToggleMobileSearch,
}: RemindersToolbarProps) {
  const { t } = useLocale();

  return (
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
            onChange={onTabChange}
            size="responsive"
          />
        </div>

        <Button
          type="button"
          variant={mobileSearchOpen || searchQuery ? "secondary" : "outline"}
          size="iconTouch"
          aria-label={t.reminders.openSearch}
          aria-expanded={mobileSearchOpen || Boolean(searchQuery)}
          onClick={onToggleMobileSearch}
          className="shrink-0 sm:hidden"
        >
          <Search className="h-4 w-4" aria-hidden="true" />
        </Button>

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
            onChange={(event) => onSearchQueryChange(event.target.value)}
            onBlur={onSearchBlur}
            placeholder={t.reminders.searchPlaceholder}
            aria-label={t.reminders.searchPlaceholder}
            className="w-full pl-9 pr-9 text-[13px]"
          />
          {searchQuery ? null : <SearchShortcutHint className="right-3" />}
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
            onChange={(event) => onSearchQueryChange(event.target.value)}
            onBlur={onSearchBlur}
            placeholder={t.reminders.searchPlaceholder}
            aria-label={t.reminders.searchPlaceholder}
            className="w-full pl-9 pr-10 text-[14px]"
          />
          {searchQuery ? (
            <button
              type="button"
              aria-label={t.reminders.clearSearch}
              onClick={() => onSearchQueryChange("")}
              className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full before:absolute before:-inset-1.5 before:content-[''] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
