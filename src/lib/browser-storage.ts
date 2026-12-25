export type StorageReader = Pick<Storage, "getItem">;
export type StorageReadWriter = Pick<Storage, "getItem" | "setItem">;

/** Safely returns window.localStorage when accessible, or null on SSR / blocked privacy settings. */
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

/** Reads a value from browser storage, returning null when storage is unavailable or throws. */
export function readStorageItem(
  key: string,
  storage: StorageReader | null = getBrowserStorage(),
): string | null {
  if (!storage) {
    return null;
  }

  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

/** Writes a value to browser storage, returning false when storage is unavailable or throws. */
export function writeStorageItem(
  key: string,
  value: string,
  storage: StorageReadWriter | null = getBrowserStorage(),
): boolean {
  if (!storage) {
    return false;
  }

  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
