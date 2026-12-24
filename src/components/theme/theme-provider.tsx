"use client";

import { createContext, useContext, useEffect, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

import {
  isThemeMode,
  type ResolvedTheme,
  resolveThemeMode,
  THEME_STORAGE_KEY,
  type ThemeMode,
} from "./theme-constants";

interface ThemeSnapshot {
  theme: ThemeMode;
  resolvedTheme: ResolvedTheme;
}

interface ThemeContextValue extends ThemeSnapshot {
  setTheme: (mode: ThemeMode) => void;
}

const SERVER_SNAPSHOT: ThemeSnapshot = {
  theme: "system",
  resolvedTheme: "light",
};

const listeners = new Set<() => void>();
let cachedSnapshot: ThemeSnapshot = SERVER_SNAPSHOT;
let memoryTheme: ThemeMode | null = null;
let activeMediaQuery: MediaQueryList | null = null;

function readStoredTheme(): ThemeMode {
  if (typeof window === "undefined") {
    return memoryTheme ?? "system";
  }
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (isThemeMode(stored)) {
      memoryTheme = stored;
      return stored;
    }
    return memoryTheme ?? "system";
  } catch {
    return memoryTheme ?? "system";
  }
}

function readPrefersDark(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function applyThemeToDocument(resolvedTheme: ResolvedTheme): void {
  if (typeof document === "undefined") {
    return;
  }
  const root = document.documentElement;
  const isDark = resolvedTheme === "dark";
  root.classList.toggle("dark", isDark);
  root.classList.toggle("cc--darkmode", isDark);
  root.style.colorScheme = resolvedTheme;
}

function getClientSnapshot(): ThemeSnapshot {
  const theme = readStoredTheme();
  const resolvedTheme = resolveThemeMode(theme, readPrefersDark());
  if (cachedSnapshot.theme === theme && cachedSnapshot.resolvedTheme === resolvedTheme) {
    return cachedSnapshot;
  }
  cachedSnapshot = { theme, resolvedTheme };
  return cachedSnapshot;
}

function getServerSnapshot(): ThemeSnapshot {
  return SERVER_SNAPSHOT;
}

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

function handleExternalChange(): void {
  const next = getClientSnapshot();
  applyThemeToDocument(next.resolvedTheme);
  notifyListeners();
}

function handleStorageEvent(event: StorageEvent): void {
  if (event.key === null || event.key === THEME_STORAGE_KEY) {
    if (event.newValue === null) {
      memoryTheme = null;
    } else if (isThemeMode(event.newValue)) {
      memoryTheme = event.newValue;
    }
    handleExternalChange();
  }
}

function subscribe(listener: () => void): () => void {
  const isFirstSubscriber = listeners.size === 0;
  listeners.add(listener);

  if (typeof window === "undefined") {
    return () => {
      listeners.delete(listener);
    };
  }

  if (isFirstSubscriber) {
    activeMediaQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-color-scheme: dark)")
        : null;
    window.addEventListener("storage", handleStorageEvent);
    activeMediaQuery?.addEventListener("change", handleExternalChange);
  }

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener("storage", handleStorageEvent);
      activeMediaQuery?.removeEventListener("change", handleExternalChange);
      activeMediaQuery = null;
    }
  };
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function updateThemePreference(mode: ThemeMode): void {
  const prevResolved = getClientSnapshot().resolvedTheme;
  const resolvedTheme = resolveThemeMode(mode, readPrefersDark());

  const persistAndCommit = (sync: boolean) => {
    memoryTheme = mode;
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch {
      // Storage may be unavailable in restricted contexts; memoryTheme preserves state.
    }
    cachedSnapshot = { theme: mode, resolvedTheme };
    applyThemeToDocument(resolvedTheme);
    if (sync) {
      flushSync(notifyListeners);
    } else {
      notifyListeners();
    }
  };

  if (
    prevResolved !== resolvedTheme &&
    typeof document !== "undefined" &&
    typeof document.startViewTransition === "function" &&
    !prefersReducedMotion()
  ) {
    try {
      document.startViewTransition(() => {
        persistAndCommit(true);
      });
      return;
    } catch {
      // Fall back to synchronous update if a transition cannot start.
    }
  }

  persistAndCommit(false);
}

const ThemeContext = createContext<ThemeContextValue>({
  ...SERVER_SNAPSHOT,
  setTheme: () => {},
});

/** Synchronizes light, dark, and system theme preferences across storage, OS changes, and DOM. */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const snapshot = useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot);

  useEffect(() => {
    applyThemeToDocument(snapshot.resolvedTheme);
  }, [snapshot.resolvedTheme]);

  return (
    <ThemeContext.Provider
      value={{
        theme: snapshot.theme,
        resolvedTheme: snapshot.resolvedTheme,
        setTheme: updateThemePreference,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

/** Reads the active theme preference, resolved polarity, and setter. */
export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
