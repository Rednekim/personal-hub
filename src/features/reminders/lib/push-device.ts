import {
  readStorageItem,
  type StorageReader,
  type StorageReadWriter,
  writeStorageItem,
} from "@/lib/browser-storage";

const PUSH_PREVIEW_DEVICE_ID_KEY = "personalhub.pushPreviewDeviceId";
export const PUSH_PREVIEW_ENDPOINT_PREFIX = "https://push.personalhub.local/browser-preview/";

let memoryFallbackDeviceId: string | null = null;

/** Builds the deterministic local preview push endpoint for a browser device ID. */
export function buildPreviewPushEndpoint(deviceId: string): string {
  return `${PUSH_PREVIEW_ENDPOINT_PREFIX}${deviceId}`;
}

/** Reads the persisted preview device ID from storage (falling back to the session ID in memory). */
export function getStoredPreviewDeviceId(storage?: StorageReader | null): string | null {
  const existing = readStorageItem(PUSH_PREVIEW_DEVICE_ID_KEY, storage)?.trim();
  return existing || memoryFallbackDeviceId;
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
  if (!writeStorageItem(PUSH_PREVIEW_DEVICE_ID_KEY, nextId, storage)) {
    memoryFallbackDeviceId = nextId;
  }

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
