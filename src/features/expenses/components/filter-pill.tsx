import { X } from "lucide-react";
import type * as React from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface FilterPillProps {
  onRemove: () => void;
  className?: string;
  children: React.ReactNode;
}

/** An active expense filter that a click removes. */
export function FilterPill({ onRemove, className, children }: FilterPillProps) {
  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      onClick={onRemove}
      className={cn("border border-border text-[13px] md:min-h-8", className)}
    >
      <span>{children}</span>
      <X className="h-3.5 w-3.5" aria-hidden="true" />
    </Button>
  );
}
