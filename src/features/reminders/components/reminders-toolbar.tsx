"use client";

import { Search } from "lucide-react";
import type * as React from "react";

import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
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

  function clearSearch(inputRef: React.RefObject<HTMLInputElement | null>) {
    onSearchQueryChange("");
    inputRef.current?.focus();
  }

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

        <SearchField
          ref={searchInputRef}
          value={searchQuery}
          onValueChange={onSearchQueryChange}
          onClear={() => clearSearch(searchInputRef)}
          onBlur={onSearchBlur}
          label={t.reminders.searchPlaceholder}
          clearLabel={t.reminders.clearSearch}
          className="hidden w-56 sm:block"
          inputClassName="text-[13px]"
        />
      </div>

      {mobileSearchOpen || searchQuery ? (
        <SearchField
          ref={mobileSearchInputRef}
          controlSize="lg"
          value={searchQuery}
          onValueChange={onSearchQueryChange}
          onClear={() => clearSearch(mobileSearchInputRef)}
          onBlur={onSearchBlur}
          label={t.reminders.searchPlaceholder}
          clearLabel={t.reminders.clearSearch}
          className="sm:hidden"
          inputClassName="text-[14px]"
        />
      ) : null}
    </div>
  );
}
