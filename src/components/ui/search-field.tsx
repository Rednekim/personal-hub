import { Search, X } from "lucide-react";
import type * as React from "react";

import { Button } from "@/components/ui/button";
import { Input, type InputProps } from "@/components/ui/input";
import { SearchShortcutHint } from "@/components/ui/search-shortcut-hint";
import { cn } from "@/lib/utils";

export interface SearchFieldProps extends Pick<InputProps, "ref" | "controlSize" | "onBlur"> {
  value: string;
  onValueChange: (value: string) => void;
  onClear: () => void;
  /** Used as the placeholder and the accessible name. */
  label: string;
  clearLabel: string;
  className?: string;
  inputClassName?: string;
}

/** Pill search input with a clear button. Esc clears it, and an empty field shows the `/` hint. */
export function SearchField({
  value,
  onValueChange,
  onClear,
  label,
  clearLabel,
  className,
  inputClassName,
  ...inputProps
}: SearchFieldProps) {
  function handleKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Escape" && value) {
      event.preventDefault();
      onClear();
    }
  }

  return (
    <div className={cn("relative", className)}>
      <Search
        className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        type="search"
        shape="pill"
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={label}
        aria-label={label}
        className={cn(
          "w-full pl-10 pr-10 [&::-webkit-search-cancel-button]:hidden",
          inputClassName,
        )}
        {...inputProps}
      />
      {value ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={clearLabel}
          onClick={onClear}
          className="absolute right-1.5 top-1/2 h-8 w-8 -translate-y-1/2 text-muted-foreground before:absolute before:-inset-1.5 before:content-['']"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      ) : (
        <SearchShortcutHint className="right-3" />
      )}
    </div>
  );
}
