import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/** Without its own file this route would show the account skeleton. */
export default function Loading() {
  return (
    <div aria-busy="true" className="mx-auto max-w-md space-y-6">
      <Card className="space-y-4 p-6">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full rounded-full" />
      </Card>
    </div>
  );
}
