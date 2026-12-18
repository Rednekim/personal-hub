import { Skeleton } from "@/components/ui/skeleton";

/** Fixed-height Suspense fallback matching the Reminders workspace geometry. */
export function RemindersSkeleton() {
  return (
    <output aria-busy="true" aria-label="Loading reminders workspace" className="block space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Skeleton className="h-9 w-48" />
        <Skeleton className="h-10 w-52" />
      </div>

      <Skeleton className="h-[44px] w-72 rounded-md" />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Skeleton className="h-[380px] w-full rounded-md lg:col-span-5" />
        <Skeleton className="h-[380px] w-full rounded-md lg:col-span-7" />
      </div>

      <Skeleton className="h-[220px] w-full rounded-md" />
    </output>
  );
}
