import Link from "next/link";

import { cn } from "@/lib/utils";

interface BrandMarkProps {
  href?: string;
  inverted?: boolean;
  className?: string;
}

/** Swiss square accent mark paired with the PersonalHub wordmark. */
export function BrandMark({ href = "/", inverted = false, className }: BrandMarkProps) {
  const content = (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span aria-hidden="true" className="inline-block h-3.5 w-3.5 shrink-0 bg-accent-red" />
      <span
        className={cn(
          "font-display text-lg font-bold tracking-[-0.03em]",
          inverted ? "text-primary-foreground" : "text-foreground",
        )}
      >
        PersonalHub
      </span>
    </span>
  );

  if (!href) {
    return content;
  }

  return (
    <Link
      href={href}
      className="inline-flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {content}
    </Link>
  );
}
