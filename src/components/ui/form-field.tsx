import type * as React from "react";

import { cn } from "@/lib/utils";

export interface FormFieldProps {
  id: string;
  label: string;
  error?: string;
  className?: string;
  children: React.ReactNode;
}

/** Labeled form field wrapper with optional inline validation error text. */
export function FormField({ id, label, error, className, children }: FormFieldProps) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={id} className="block text-[13px] font-medium text-foreground">
        {label}
      </label>
      {children}
      {error ? <p className="text-[12.5px] text-destructive">{error}</p> : null}
    </div>
  );
}

export interface FormErrorProps {
  message: string | null | undefined;
  className?: string;
}

/** Accessible inline alert message for form and action errors. */
export function FormError({ message, className }: FormErrorProps) {
  if (!message) {
    return null;
  }
  return (
    <p role="alert" className={cn("text-[13.5px] font-medium text-destructive", className)}>
      {message}
    </p>
  );
}
