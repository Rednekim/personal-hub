import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";

import { cn } from "@/lib/utils";

export const inputVariants = cva(
  "border border-input bg-background text-foreground placeholder:text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
  {
    variants: {
      shape: {
        default: "rounded-[var(--radius-sm)]",
        pill: "rounded-full",
      },
      controlSize: {
        sm: "h-8 px-2.5 text-[13px]",
        default: "h-9 px-3 text-[14px]",
        lg: "h-10 px-3.5 text-[15px]",
      },
    },
    defaultVariants: {
      shape: "default",
      controlSize: "default",
    },
  },
);

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement>, VariantProps<typeof inputVariants> {}

/** Shared text, date, search, and password input styled with PersonalHub semantic tokens. */
export function Input({ className, shape, controlSize, ...props }: InputProps) {
  return <input className={cn(inputVariants({ shape, controlSize }), className)} {...props} />;
}

export interface SelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement>, VariantProps<typeof inputVariants> {}

/** Shared select control styled with PersonalHub semantic tokens. */
export function Select({ className, shape, controlSize, ...props }: SelectProps) {
  return <select className={cn(inputVariants({ shape, controlSize }), className)} {...props} />;
}

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {}

/** Shared multi-line text area styled with PersonalHub semantic tokens. */
export function Textarea({ className, ...props }: TextareaProps) {
  return (
    <textarea
      className={cn(
        "w-full rounded-[var(--radius-sm)] border border-input bg-background px-3 py-2 text-[15px] text-foreground placeholder:text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
