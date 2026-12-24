import { Skeleton } from "@/components/ui/skeleton";

/** Fixed-height Suspense fallback matching the Direction 1 Reminders triage layout. */
export function RemindersSkeleton() {
  return (
    <output aria-busy="true" aria-label="Loading reminders workspace" className="block space-y-5">
      <div className="space-y-1.5">
        <Skeleton className="h-9 w-44" />
        <Skeleton className="h-5 w-36" />
      </div>

      <Skeleton className="h-[62px] w-full rounded-md" />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-[40px] w-80 rounded-md" />
        <Skeleton className="h-9 w-56 rounded-md" />
      </div>

      <div className="space-y-3">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-[240px] w-full rounded-md" />
      </div>

      <Skeleton className="h-[46px] w-full rounded-md" />
    </output>
  );
}
