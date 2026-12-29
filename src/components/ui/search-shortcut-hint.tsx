import { cn } from "@/lib/utils";

/** The `/` hint inside a search field. Wide screens only, since phones have no keyboard. */
export function SearchShortcutHint({ className }: { className?: string }) {
  return (
    <kbd
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute top-1/2 hidden -translate-y-1/2 rounded border border-border px-1.5 font-sans text-[12px] text-muted-foreground lg:inline-block",
        className,
      )}
    >
      /
    </kbd>
  );
}
