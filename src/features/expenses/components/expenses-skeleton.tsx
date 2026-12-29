"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { useLocale } from "@/lib/i18n/context";

/** Fixed-height Suspense fallback matching the Expenses workspace layout. */
export function ExpensesSkeleton() {
  const { t } = useLocale();

  return (
    <output aria-busy="true" aria-label={t.expenses.loadingWorkspace} className="block space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Skeleton className="h-9 w-36" />
          <Skeleton className="h-9 w-44 rounded-full" />
        </div>
        <div className="hidden items-center gap-2 lg:flex">
          <Skeleton className="h-9 w-36 rounded-full" />
          <Skeleton className="h-9 w-32 rounded-full" />
        </div>
      </div>

      <Skeleton className="h-[88px] w-full rounded-[var(--radius)]" />

      <div className="flex gap-6 border-b border-border pb-2.5">
        <Skeleton className="h-6 w-28" />
        <Skeleton className="h-6 w-24" />
      </div>

      <div className="space-y-2.5">
        <div className="flex flex-col gap-2 sm:flex-row">
          <Skeleton className="h-10 flex-1 rounded-full" />
          <Skeleton className="h-10 w-36 rounded-full" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-8 w-16 rounded-full" />
          <Skeleton className="h-8 w-24 rounded-full" />
          <Skeleton className="h-8 w-28 rounded-full" />
          <Skeleton className="h-8 w-24 rounded-full" />
        </div>
      </div>

      <Skeleton className="h-[380px] w-full rounded-[var(--radius)]" />
    </output>
  );
}
