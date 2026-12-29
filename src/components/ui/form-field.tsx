import type * as React from "react";
import { cloneElement, isValidElement } from "react";

import { cn } from "@/lib/utils";

export interface FormFieldProps {
  id: string;
  label: string;
  error?: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * Labeled form field wrapper with optional inline validation error text. With an error, the single
 * child control is described by it and marked invalid, so it must pass those ARIA props on.
 */
export function FormField({ id, label, error, className, children }: FormFieldProps) {
  const errorId = `${id}-error`;

  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={id} className="block text-[13px] font-medium text-foreground">
        {label}
      </label>
      {error && isValidElement<React.AriaAttributes>(children)
        ? cloneElement(children, { "aria-describedby": errorId, "aria-invalid": true })
        : children}
      {error ? (
        <p id={errorId} role="alert" className="text-[12.5px] text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export interface FormErrorProps {
  message: string | null | undefined;
  className?: string;
}

/** Defined once, so React calls it when an error appears and not on every render. */
function scrollIntoViewIfHidden(element: HTMLElement | null) {
  element?.scrollIntoView({ block: "nearest" });
}

/** Accessible inline message for form and action errors. Scrolls to itself when it appears. */
export function FormError({ message, className }: FormErrorProps) {
  if (!message) {
    return null;
  }
  return (
    <p
      ref={scrollIntoViewIfHidden}
      role="alert"
      className={cn("text-[13.5px] font-medium text-destructive", className)}
    >
      {message}
    </p>
  );
}
