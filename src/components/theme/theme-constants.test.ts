import { describe, expect, it } from "vitest";

import {
  isThemeMode,
  resolveThemeMode,
  THEME_INIT_SCRIPT,
  THEME_STORAGE_KEY,
} from "./theme-constants";

describe("theme constants and resolution", () => {
  it("validates supported theme modes and rejects unknown strings", () => {
    expect(isThemeMode("light")).toBe(true);
    expect(isThemeMode("dark")).toBe(true);
    expect(isThemeMode("system")).toBe(true);
    expect(isThemeMode("sepia")).toBe(false);
    expect(isThemeMode(null)).toBe(false);
  });

  it("resolves explicit modes and system preference accurately", () => {
    expect(resolveThemeMode("light", true)).toBe("light");
    expect(resolveThemeMode("dark", false)).toBe("dark");
    expect(resolveThemeMode("system", true)).toBe("dark");
    expect(resolveThemeMode("system", false)).toBe("light");
  });

  it("embeds the stable storage key in the pre-paint hydration script", () => {
    expect(THEME_STORAGE_KEY).toBe("personalhub-theme");
    expect(THEME_INIT_SCRIPT).toContain(JSON.stringify(THEME_STORAGE_KEY));
    expect(THEME_INIT_SCRIPT).toContain("prefers-color-scheme: dark");
  });
});
