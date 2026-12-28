import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetCloudflareContext } = vi.hoisted(() => ({
  mockGetCloudflareContext: vi.fn(),
}));

vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: mockGetCloudflareContext,
}));

import {
  deleteAttachmentObject,
  getAttachmentObject,
  getAttachmentStream,
  putAttachmentObject,
} from "./attachments";

describe("attachment storage", () => {
  let tempRoot = "";

  beforeEach(async () => {
    vi.clearAllMocks();
    mockGetCloudflareContext.mockRejectedValue(new Error("no cloudflare context"));
    tempRoot = await mkdtemp(path.join(tmpdir(), "personalhub-attachments-"));
    vi.spyOn(process, "cwd").mockReturnValue(tempRoot);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    if (tempRoot) {
      await rm(tempRoot, { recursive: true, force: true });
      tempRoot = "";
    }
  });

  it("rejects path traversal and empty keys before touching storage", async () => {
    const payload = new Uint8Array([1, 2, 3]);

    await expect(putAttachmentObject("../secret.pdf", payload, "application/pdf")).rejects.toThrow(
      "Invalid attachment storage key.",
    );
    await expect(getAttachmentObject("user-1/../../etc/passwd")).rejects.toThrow(
      "Invalid attachment storage key.",
    );
    await expect(getAttachmentStream("///")).rejects.toThrow("Invalid attachment storage key.");
    await expect(deleteAttachmentObject("")).rejects.toThrow("Invalid attachment storage key.");
  });

  it("writes, reads, streams, and deletes files in local fallback storage", async () => {
    const payload = new TextEncoder().encode("%PDF-1.4 sample slip");
    const key = "///user-1/rem-1/slip.pdf";

    await putAttachmentObject(key, payload, "application/pdf");

    const loaded = await getAttachmentObject(key);
    expect(loaded).toEqual(payload);

    const streamed = await getAttachmentStream(key);
    expect(streamed).not.toBeNull();
    expect(streamed?.size).toBe(payload.byteLength);
    expect(streamed?.etag).toMatch(/^W\/"/);
    const streamedText = await new Response(streamed?.body).text();
    expect(streamedText).toBe("%PDF-1.4 sample slip");

    await deleteAttachmentObject(key);
    expect(await getAttachmentObject(key)).toBeNull();
    expect(await getAttachmentStream(key)).toBeNull();
  });

  it("delegates to the R2 bucket binding when Cloudflare context provides ATTACHMENTS_BUCKET", async () => {
    const payload = new Uint8Array([9, 8, 7]);
    const bucket = {
      put: vi.fn().mockResolvedValue(undefined),
      get: vi.fn().mockResolvedValue({
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(payload);
            controller.close();
          },
        }),
        size: payload.byteLength,
        httpEtag: '"r2-etag"',
        arrayBuffer: async () => payload.buffer,
      }),
      delete: vi.fn().mockResolvedValue(undefined),
    };
    mockGetCloudflareContext.mockResolvedValue({ env: { ATTACHMENTS_BUCKET: bucket } });

    await putAttachmentObject("user-1/rem-1/photo.png", payload, "image/png");
    expect(bucket.put).toHaveBeenCalledWith("user-1/rem-1/photo.png", payload, {
      httpMetadata: { contentType: "image/png" },
    });

    const loaded = await getAttachmentObject("user-1/rem-1/photo.png");
    expect(loaded).toEqual(payload);

    const streamed = await getAttachmentStream("user-1/rem-1/photo.png");
    expect(streamed?.etag).toBe('"r2-etag"');
    expect(streamed?.size).toBe(3);

    await deleteAttachmentObject("user-1/rem-1/photo.png");
    expect(bucket.delete).toHaveBeenCalledWith("user-1/rem-1/photo.png");
  });
});
