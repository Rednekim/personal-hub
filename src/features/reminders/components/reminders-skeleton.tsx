"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { useLocale } from "@/lib/i18n/context";

/** Fixed-height Suspense fallback matching the Reminders hub layout. */
export function RemindersSkeleton() {
  const { t } = useLocale();

  return (
    <output
      aria-busy="true"
      aria-label={t.reminders.loadingWorkspace}
      className="block space-y-4 sm:space-y-5"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-40" />
          <Skeleton className="h-6 w-20 rounded-full" />
        </div>
        <Skeleton className="hidden h-9 w-36 rounded-full lg:block" />
      </div>

      <Skeleton className="h-[108px] w-full rounded-[var(--radius)]" />

      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-9 w-24 rounded-full" />
        <Skeleton className="h-9 w-28 rounded-full" />
        <Skeleton className="h-9 w-32 rounded-full" />
      </div>

      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-11 w-full max-w-sm rounded-full md:h-9" />
        <Skeleton className="hidden h-9 w-56 rounded-full sm:block" />
      </div>

      <div className="space-y-3">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-[220px] w-full rounded-[var(--radius)]" />
      </div>

      <Skeleton className="h-[46px] w-full rounded-[var(--radius)]" />
    </output>
  );
}
