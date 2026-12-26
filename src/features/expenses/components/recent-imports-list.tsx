"use client";

import type { ExpenseImportRecord } from "@/features/expenses/types";
import { formatUtcDate } from "@/lib/format";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

interface RecentImportsListProps {
  imports: ExpenseImportRecord[];
  limit?: number;
  itemClassName?: string;
}

/** Shared list of recent statement imports used in both the Analytics strip and Import Dialog. */
export function RecentImportsList({ imports, limit = 6, itemClassName }: RecentImportsListProps) {
  const { locale, t } = useLocale();

  return (
    <ul className="divide-y divide-border text-[13px]">
      {imports.slice(0, limit).map((item) => (
        <li
          key={item.id}
          className={cn("flex flex-wrap items-center justify-between gap-2 py-2.5", itemClassName)}
        >
          <span className="min-w-0 truncate font-medium text-foreground">
            {item.filename} ({item.fileType.toUpperCase()})
          </span>
          <span className="tabular-nums text-muted-foreground">
            +{item.insertedRows} {t.expenses.added}, {item.duplicateRows} {t.expenses.skipped} ·{" "}
            {formatUtcDate(item.createdAt, locale)}
          </span>
        </li>
      ))}
    </ul>
  );
}
