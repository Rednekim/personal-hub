"use client";

import * as PopoverPrimitive from "@radix-ui/react-popover";
import type * as React from "react";
import { useRef } from "react";

import { useCloseWatcher } from "@/lib/use-close-watcher";
import { cn } from "@/lib/utils";

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;

interface PopoverContentProps extends React.ComponentPropsWithoutRef<
  typeof PopoverPrimitive.Content
> {}

/** Accessible floating popover styled with PersonalHub surface and border tokens. */
export function PopoverContent({
  className,
  align = "start",
  sideOffset = 6,
  collisionPadding = 12,
  children,
  ...props
}: PopoverContentProps) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        align={align}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(
          "z-[60] max-h-[var(--radix-popover-content-available-height)] w-auto max-w-[calc(100vw-24px)] overflow-y-auto rounded-[var(--radius)] border border-border bg-popover p-0 text-popover-foreground shadow-lg outline-none",
          className,
        )}
        {...props}
      >
        {children}
        <CloseOnBack />
      </PopoverPrimitive.Content>
    </PopoverPrimitive.Portal>
  );
}

/** Mounted with the open popover, so Back closes the popover before the sheet around it. */
function CloseOnBack() {
  const closeRef = useRef<HTMLButtonElement>(null);
  useCloseWatcher(() => closeRef.current?.click());
  return <PopoverPrimitive.Close ref={closeRef} hidden />;
}
