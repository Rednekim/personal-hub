import { createReadStream } from "node:fs";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";

import { getCloudflareContext } from "@opennextjs/cloudflare";

interface R2ObjectBodyLike {
  body: ReadableStream<Uint8Array>;
  size?: number;
  httpEtag?: string;
  arrayBuffer: () => Promise<ArrayBuffer>;
}

interface R2BucketLike {
  put: (
    key: string,
    value: ArrayBuffer | ArrayBufferView | string,
    options?: { httpMetadata?: { contentType?: string } },
  ) => Promise<unknown>;
  get: (key: string) => Promise<R2ObjectBodyLike | null>;
  delete: (key: string) => Promise<void>;
}

export interface AttachmentStreamResult {
  body: ReadableStream<Uint8Array>;
  size?: number;
  etag?: string;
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

/** Streams an attachment directly from Cloudflare R2 EU or local .data/attachments/ without buffering. */
export async function getAttachmentStream(key: string): Promise<AttachmentStreamResult | null> {
  const safeKey = sanitizeStorageKey(key);
  const bucket = await resolveR2Bucket();
  if (bucket) {
    const object = await bucket.get(safeKey);
    if (!object) {
      return null;
    }
    return {
      body: object.body,
      size: object.size,
      etag: object.httpEtag,
    };
  }

  try {
    const target = localFilePath(safeKey);
    const info = await stat(target);
    const etag = `W/"${info.size.toString(16)}-${Math.trunc(info.mtimeMs).toString(16)}"`;
    const body = Readable.toWeb(createReadStream(target)) as ReadableStream<Uint8Array>;
    return {
      body,
      size: info.size,
      etag,
    };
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
