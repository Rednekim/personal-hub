import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { getCloudflareContext } from "@opennextjs/cloudflare";

interface R2BucketLike {
  put: (
    key: string,
    value: ArrayBuffer | ArrayBufferView | string,
    options?: { httpMetadata?: { contentType?: string } },
  ) => Promise<unknown>;
  get: (key: string) => Promise<{ arrayBuffer: () => Promise<ArrayBuffer> } | null>;
  delete: (key: string) => Promise<void>;
}

function sanitizeStorageKey(key: string): string {
  const safe = key.replace(/[^a-zA-Z0-9._/-]/g, "_").replace(/^\/+/, "");
  if (!safe || safe.includes("..")) {
    throw new Error("Invalid attachment storage key.");
  }
  return safe;
}

async function resolveR2Bucket(): Promise<R2BucketLike | null> {
  try {
    const context = await getCloudflareContext({ async: true });
    const envRecord = context.env as unknown as Record<string, unknown>;
    const bucket = envRecord.ATTACHMENTS_BUCKET;
    if (
      bucket &&
      typeof bucket === "object" &&
      "put" in bucket &&
      "get" in bucket &&
      "delete" in bucket
    ) {
      return bucket as R2BucketLike;
    }
  } catch {
    // Outside Cloudflare Workers request context (local Node dev or Vitest).
  }
  return null;
}

function localFilePath(safeKey: string): string {
  const baseDir = path.resolve(process.cwd(), ".data", "attachments");
  const resolved = path.resolve(baseDir, safeKey);
  if (!resolved.startsWith(`${baseDir}${path.sep}`)) {
    throw new Error("Attachment path escapes storage root.");
  }
  return resolved;
}

/** Stores an attachment binary in Cloudflare R2 EU or local .data/attachments/ fallback. */
export async function putAttachmentObject(
  key: string,
  bytes: Uint8Array,
  contentType: string,
): Promise<void> {
  const safeKey = sanitizeStorageKey(key);
  const bucket = await resolveR2Bucket();
  if (bucket) {
    await bucket.put(safeKey, bytes, {
      httpMetadata: { contentType },
    });
    return;
  }

  const target = localFilePath(safeKey);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, bytes);
}

/** Retrieves an attachment binary from Cloudflare R2 EU or local .data/attachments/ fallback. */
export async function getAttachmentObject(key: string): Promise<Uint8Array | null> {
  const safeKey = sanitizeStorageKey(key);
  const bucket = await resolveR2Bucket();
  if (bucket) {
    const object = await bucket.get(safeKey);
    if (!object) {
      return null;
    }
    return new Uint8Array(await object.arrayBuffer());
  }

  try {
    const buffer = await readFile(localFilePath(safeKey));
    return new Uint8Array(buffer);
  } catch {
    return null;
  }
}

/** Deletes an attachment binary from Cloudflare R2 EU or local .data/attachments/ fallback. */
export async function deleteAttachmentObject(key: string): Promise<void> {
  const safeKey = sanitizeStorageKey(key);
  const bucket = await resolveR2Bucket();
  if (bucket) {
    await bucket.delete(safeKey);
    return;
  }

  await rm(localFilePath(safeKey), { force: true });
}
