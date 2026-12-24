import { afterEach, describe, expect, it, vi } from "vitest";

import { getBrowserStorage, readStorageItem, writeStorageItem } from "./browser-storage";

function createMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
}

describe("browser-storage helpers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("safely resolves window.localStorage when available, missing, or blocked", () => {
    expect(getBrowserStorage()).toBeNull();

    const fakeStorage = createMemoryStorage();
    vi.stubGlobal("window", { localStorage: fakeStorage });
    expect(getBrowserStorage()).toBe(fakeStorage);

    const blockedWindow = {};
    Object.defineProperty(blockedWindow, "localStorage", {
      get() {
        throw new Error("SecurityError");
      },
    });
    vi.stubGlobal("window", blockedWindow);
    expect(getBrowserStorage()).toBeNull();
  });

  it("reads and writes items safely and handles missing or throwing storage", () => {
    const storage = createMemoryStorage();

    expect(readStorageItem("k", storage)).toBeNull();
    expect(writeStorageItem("k", "v", storage)).toBe(true);
    expect(readStorageItem("k", storage)).toBe("v");

    expect(readStorageItem("k", null)).toBeNull();
    expect(writeStorageItem("k", "v", null)).toBe(false);

    const throwingStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("quota exceeded");
      },
    };
    expect(readStorageItem("k", throwingStorage)).toBeNull();
    expect(writeStorageItem("k", "v", throwingStorage)).toBe(false);
  });
});
