import Link from "next/link";

import { cn } from "@/lib/utils";

import { BentoHubIcon } from "./bento-hub-icon";

interface BrandMarkProps {
  href?: string;
  className?: string;
}

/** Modular bento hub emblem paired with the PersonalHub wordmark. */
export function BrandMark({ href = "/", className }: BrandMarkProps) {
  const content = (
    <span className={cn("inline-flex items-center gap-1.5 sm:gap-2.5", className)}>
      <BentoHubIcon className="h-6 w-6 shrink-0 sm:h-7 sm:w-7" />
      <span className="font-display text-[16px] font-bold tracking-[-0.03em] text-foreground sm:text-lg">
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
      className="inline-flex min-h-11 shrink-0 items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0"
    >
      {content}
    </Link>
  );
}
