"use client";

import dynamic from "next/dynamic";

import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocale } from "@/lib/i18n/context";

function SecurityControlsSkeleton() {
  const { t } = useLocale();

  return (
    <output aria-busy="true" aria-label={t.security.loadingSettings} className="block space-y-6">
      {["password", "two-factor", "sessions"].map((card) => (
        <Card key={card} className="space-y-3 p-6">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-4 w-full max-w-sm" />
          <Skeleton className="h-10 w-44" />
        </Card>
      ))}
    </output>
  );
}

/**
 * Keeps the Security tab's code out of `/account` until the tab renders. The wrapper is a
 * Client Component because `next/dynamic` in a Server Component does not split client code.
 */
export const SecurityControlsLazy = dynamic(
  () => import("./security-controls").then((mod) => mod.SecurityControls),
  { loading: SecurityControlsSkeleton },
);
