import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";

import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        destructiveOutline:
          "border border-destructive/40 bg-card text-destructive hover:bg-danger-soft hover:text-destructive",
        outline: "border border-input bg-card hover:bg-accent hover:text-accent-foreground",
        secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
        linkMuted: "text-muted-foreground underline-offset-4 hover:text-foreground hover:underline",
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 px-3 text-xs",
        lg: "h-10 px-6",
        /** Text without its own height or padding, for link variants inside a line or a row. */
        inline: "text-[13px]",
        icon: "h-9 w-9",
        iconTouch: "min-h-11 min-w-11 sm:min-h-9 sm:min-w-9",
      },
      touch: {
        true: "min-h-11 sm:min-h-9",
        false: "",
      },
    },
    compoundVariants: [
      {
        size: "sm",
        touch: true,
        class: "min-h-11 sm:min-h-8",
      },
      {
        size: "icon",
        touch: true,
        class: "min-h-11 min-w-11 sm:min-h-9 sm:min-w-9",
      },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
      touch: false,
    },
  },
);

export interface ButtonProps
  extends React.ComponentProps<"button">, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({
  className,
  variant,
  size,
  touch,
  asChild = false,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return <Comp className={cn(buttonVariants({ variant, size, touch, className }))} {...props} />;
}
