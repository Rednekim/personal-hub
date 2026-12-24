import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";

import { cn } from "@/lib/utils";

export const badgeVariants = cva(
  "inline-flex items-center justify-center whitespace-nowrap rounded-full font-medium tabular-nums",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground",
        muted: "bg-muted text-muted-foreground font-normal",
        neutral: "bg-muted text-foreground",
        danger: "bg-danger-soft text-destructive font-semibold",
      },
      size: {
        xs: "min-w-4 px-1.5 py-0.5 text-[11px] leading-none",
        sm: "px-2 py-0.5 text-[12px]",
        md: "px-2.5 py-0.5 text-[12.5px]",
      },
    },
    defaultVariants: {
      variant: "neutral",
      size: "sm",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

/** Pill badge for statuses, counts, and overdue indicators. */
export function Badge({ className, variant, size, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant, size }), className)} {...props} />;
}
