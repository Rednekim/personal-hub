import { Skeleton } from "@/components/ui/skeleton";

export function AccountSummarySkeleton() {
  return (
    <output
      aria-busy="true"
      aria-label="Loading account details"
      className="block h-[260px] rounded-lg border border-border p-6"
    >
      <div className="space-y-4">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-4 w-72" />
        <div className="space-y-2 pt-4">
          <Skeleton className="h-9 w-44" />
          <Skeleton className="h-9 w-64" />
        </div>
      </div>
    </output>
  );
}
