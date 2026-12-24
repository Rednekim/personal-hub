"use client";

import { Monitor, Moon, Sun } from "lucide-react";

import { SegmentedControl, type SegmentedOption } from "@/components/ui/segmented-control";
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

  const options: ReadonlyArray<SegmentedOption<ThemeMode>> = [
    {
      value: "light",
      label: t.account.themeLight,
      icon: <Sun className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
    },
    {
      value: "dark",
      label: t.account.themeDark,
      icon: <Moon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
    },
    {
      value: "system",
      label: t.account.themeSystem,
      icon: <Monitor className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
    },
  ];

  return (
    <SegmentedControl
      ariaLabel={t.account.themeTitle}
      value={theme}
      options={options}
      onChange={setTheme}
      size="responsive"
      className={className}
    />
  );
}
