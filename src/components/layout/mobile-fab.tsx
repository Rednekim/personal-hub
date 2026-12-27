"use client";

import type * as React from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface MobileFabProps {
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  className?: string;
}

/** Mobile thumb-zone floating action button positioned above the bottom navigation bar. */
export function MobileFab({ label, icon, onClick, className }: MobileFabProps) {
  return (
    <Button
      type="button"
      onClick={onClick}
      className={cn(
        "fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 z-30 min-h-11 px-4 shadow-md lg:hidden",
        className,
      )}
    >
      {icon}
      <span>{label}</span>
    </Button>
  );
}
