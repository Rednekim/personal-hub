export const THEME_STORAGE_KEY = "personalhub-theme";

export const THEME_MODES = ["light", "dark", "system"] as const;

export type ThemeMode = (typeof THEME_MODES)[number];
export type ResolvedTheme = "light" | "dark";

/** Returns true when a persisted or user-supplied value is a valid theme preference. */
export function isThemeMode(value: unknown): value is ThemeMode {
  return value === "light" || value === "dark" || value === "system";
}

/** Resolves a theme preference against the current OS color scheme. */
export function resolveThemeMode(mode: ThemeMode, prefersDark: boolean): ResolvedTheme {
  if (mode === "dark") {
    return "dark";
  }
  if (mode === "light") {
    return "light";
  }
  return prefersDark ? "dark" : "light";
}

/**
 * Blocking inline script run in <head> before first paint so dark mode never flashes light.
 * Storage reads are isolated so OS dark-mode detection still runs when localStorage is blocked.
 */
export const THEME_INIT_SCRIPT = `(function(){var s=null;try{s=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});}catch(_){}try{var m=s==="light"||s==="dark"||s==="system"?s:"system";var d=m==="dark"||(m==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;r.classList.toggle("dark",d);r.classList.toggle("cc--darkmode",d);r.style.colorScheme=d?"dark":"light";}catch(_){}})();`;
