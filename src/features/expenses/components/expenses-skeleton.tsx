import { Skeleton } from "@/components/ui/skeleton";

/** Fixed-height Suspense fallback matching the Expenses workspace layout. */
export function ExpensesSkeleton() {
  return (
    <output aria-busy="true" aria-label="Loading expenses workspace" className="block space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Skeleton className="h-9 w-48" />
        <Skeleton className="h-10 w-40" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Skeleton className="h-[104px] w-full rounded-md" />
        <Skeleton className="h-[104px] w-full rounded-md" />
        <Skeleton className="h-[104px] w-full rounded-md" />
      </div>

      <Skeleton className="h-[56px] w-full rounded-md" />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Skeleton className="h-[320px] w-full rounded-md lg:col-span-7" />
        <Skeleton className="h-[320px] w-full rounded-md lg:col-span-5" />
      </div>

      <Skeleton className="h-[360px] w-full rounded-md" />
    </output>
  );
}
