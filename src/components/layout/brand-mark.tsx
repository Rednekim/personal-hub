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
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <BentoHubIcon className="h-7 w-7 shrink-0" />
      <span className="font-display text-lg font-bold tracking-[-0.03em] text-foreground">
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
