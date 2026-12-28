import { afterEach, describe, expect, it, vi } from "vitest";

import { createMemoryStorage } from "@/test/memory-storage";

import { getBrowserStorage, readStorageItem, writeStorageItem } from "./browser-storage";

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
