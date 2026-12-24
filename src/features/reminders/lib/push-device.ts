const PUSH_PREVIEW_DEVICE_ID_KEY = "personalhub.pushPreviewDeviceId";
const PUSH_PREVIEW_ENDPOINT_PREFIX = "https://push.personalhub.local/browser-preview/";

type StorageReader = Pick<Storage, "getItem">;
type StorageReadWriter = Pick<Storage, "getItem" | "setItem">;

let memoryFallbackDeviceId: string | null = null;

/** Safely returns window.localStorage when accessible, or null if blocked by browser privacy settings. */
export function getBrowserStorage(): Storage | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Builds the deterministic local preview push endpoint for a browser device ID. */
export function buildPreviewPushEndpoint(deviceId: string): string {
  return `${PUSH_PREVIEW_ENDPOINT_PREFIX}${deviceId}`;
}

/** Reads the persisted preview device ID from storage (falling back to the session ID in memory). */
export function getStoredPreviewDeviceId(storage?: StorageReader | null): string | null {
  if (storage) {
    try {
      const existing = storage.getItem(PUSH_PREVIEW_DEVICE_ID_KEY)?.trim();
      if (existing) {
        return existing;
      }
    } catch {
      // Fall through to in-memory fallback below.
    }
  }

  return memoryFallbackDeviceId;
}

/** Returns the browser's stable preview device ID, creating and storing one on first use. */
export function getOrCreatePreviewDeviceId(
  storage?: StorageReadWriter | null,
  createId: () => string = () => crypto.randomUUID(),
): string {
  const existing = getStoredPreviewDeviceId(storage);
  if (existing) {
    return existing;
  }

  const nextId = createId();
  if (storage) {
    try {
      storage.setItem(PUSH_PREVIEW_DEVICE_ID_KEY, nextId);
      return nextId;
    } catch {
      // Fall back to in-memory ID for the rest of this session when storage writes fail.
    }
  }

  memoryFallbackDeviceId = nextId;
  return nextId;
}

/** Resets the in-memory fallback ID (used by unit tests). */
export function resetMemoryPreviewDeviceIdForTests(): void {
  memoryFallbackDeviceId = null;
}

/** Checks whether a push subscription endpoint is already registered for the current user. */
export function isEndpointRegistered(
  endpoint: string | null | undefined,
  registeredEndpoints: readonly string[],
): boolean {
  return Boolean(endpoint && registeredEndpoints.includes(endpoint));
}
