import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";

import { cn } from "@/lib/utils";

export const toggleChipVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      active: {
        true: "border-primary bg-primary text-primary-foreground",
        false: "border-input bg-background text-foreground hover:bg-muted hover:text-foreground",
      },
      dashed: {
        true: "border-dashed text-muted-foreground hover:text-foreground",
        false: "",
      },
      size: {
        sm: "min-h-9 px-2.5 text-[12px] sm:min-h-[30px]",
        md: "min-h-9 px-3 text-[13px]",
        responsive: "min-h-11 px-3.5 text-[13px] md:min-h-8 md:px-3",
      },
    },
    compoundVariants: [
      {
        active: true,
        dashed: true,
        class:
          "border-solid border-primary bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground",
      },
    ],
    defaultVariants: {
      active: false,
      dashed: false,
      size: "md",
    },
  },
);

export interface ToggleChipProps
  extends
    Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "type">,
    VariantProps<typeof toggleChipVariants> {}

/** Pill toggle chip for filters, quick presets, and alert offset selection. */
export function ToggleChip({ className, active, dashed, size, ...props }: ToggleChipProps) {
  const resolvedAriaPressed =
    "aria-pressed" in props
      ? props["aria-pressed"]
      : active !== undefined
        ? Boolean(active)
        : undefined;

  return (
    <button
      type="button"
      className={cn(toggleChipVariants({ active, dashed, size }), className)}
      {...props}
      aria-pressed={resolvedAriaPressed}
    />
  );
}
