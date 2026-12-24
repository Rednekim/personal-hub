import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  buildPreviewPushEndpoint,
  getBrowserStorage,
  getOrCreatePreviewDeviceId,
  getStoredPreviewDeviceId,
  isEndpointRegistered,
  resetMemoryPreviewDeviceIdForTests,
} from "./push-device";

function createMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
}

describe("push-device helpers", () => {
  beforeEach(() => {
    resetMemoryPreviewDeviceIdForTests();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("safely resolves browser storage when available or blocked", () => {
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

  it("persists a preview device ID on first use and reuses it on subsequent calls", () => {
    const storage = createMemoryStorage();
    let calls = 0;
    const createId = () => `device-${++calls}`;

    const first = getOrCreatePreviewDeviceId(storage, createId);
    const second = getOrCreatePreviewDeviceId(storage, createId);

    expect(first).toBe("device-1");
    expect(second).toBe("device-1");
    expect(calls).toBe(1);
    expect(getStoredPreviewDeviceId(storage)).toBe("device-1");
    expect(buildPreviewPushEndpoint(first)).toBe(
      "https://push.personalhub.local/browser-preview/device-1",
    );
  });

  it("ignores blank stored values and retains an in-memory fallback when storage throws", () => {
    const blankStorage = createMemoryStorage({ "personalhub.pushPreviewDeviceId": "   " });
    expect(getStoredPreviewDeviceId(blankStorage)).toBeNull();

    const throwingStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("quota exceeded");
      },
    };
    expect(getStoredPreviewDeviceId(throwingStorage)).toBeNull();

    let calls = 0;
    const first = getOrCreatePreviewDeviceId(throwingStorage, () => `fallback-${++calls}`);
    const second = getOrCreatePreviewDeviceId(throwingStorage, () => `fallback-${++calls}`);

    expect(first).toBe("fallback-1");
    expect(second).toBe("fallback-1");
    expect(getStoredPreviewDeviceId(throwingStorage)).toBe("fallback-1");
  });

  it("detects whether an endpoint is already registered", () => {
    const registered = [
      "https://push.personalhub.local/browser-preview/device-1",
      "https://fcm.googleapis.com/fcm/send/abc",
    ];

    expect(
      isEndpointRegistered("https://push.personalhub.local/browser-preview/device-1", registered),
    ).toBe(true);
    expect(
      isEndpointRegistered("https://push.personalhub.local/browser-preview/device-2", registered),
    ).toBe(false);
    expect(isEndpointRegistered(null, registered)).toBe(false);
  });
});
