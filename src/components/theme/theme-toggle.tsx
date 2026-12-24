"use client";

import { Monitor, Moon, Sun } from "lucide-react";

import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

import type { ThemeMode } from "./theme-constants";
import { useTheme } from "./theme-provider";

interface ThemeToggleProps {
  compact?: boolean;
  className?: string;
}

/** Compact one-click Light/Dark toggle for headers and the desktop sidebar footer. */
export function ThemeToggle({ compact = false, className }: ThemeToggleProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const { t } = useLocale();

  function handleToggle() {
    setTheme(resolvedTheme === "dark" ? "light" : "dark");
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      title={t.nav.toggleTheme}
      className={cn(
        "inline-flex items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors duration-150 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        compact ? "h-8 w-8" : "h-11 w-11 md:h-8 md:w-8",
        className,
      )}
    >
      <span className="sr-only dark:hidden">{t.nav.switchToDark}</span>
      <span className="sr-only hidden dark:inline">{t.nav.switchToLight}</span>
      <Moon className="block h-4 w-4 dark:hidden" aria-hidden="true" />
      <Sun className="hidden h-4 w-4 dark:block" aria-hidden="true" />
    </button>
  );
}

interface ThemeSelectorProps {
  className?: string;
}

/** Three-option segmented selector (Light, Dark, System) for Account preferences. */
export function ThemeSelector({ className }: ThemeSelectorProps) {
  const { theme, setTheme } = useTheme();
  const { t } = useLocale();

  const options: ReadonlyArray<{ id: ThemeMode; label: string; icon: typeof Sun }> = [
    { id: "light", label: t.account.themeLight, icon: Sun },
    { id: "dark", label: t.account.themeDark, icon: Moon },
    { id: "system", label: t.account.themeSystem, icon: Monitor },
  ];

  return (
    <fieldset
      aria-label={t.account.themeTitle}
      className={cn(
        "inline-flex flex-wrap rounded-full border border-border bg-muted p-0.5",
        className,
      )}
    >
      {options.map((option) => {
        const Icon = option.icon;
        const active = theme === option.id;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={active}
            onClick={() => setTheme(option.id)}
            className={cn(
              "inline-flex min-h-11 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium transition-colors duration-150 md:min-h-8 md:px-3",
              active
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{option.label}</span>
          </button>
        );
      })}
    </fieldset>
  );
}
