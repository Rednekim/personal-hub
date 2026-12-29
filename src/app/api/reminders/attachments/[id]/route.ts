import { and, eq } from "drizzle-orm";

import { getServerSession } from "@/server/auth";
import { db } from "@/server/db";
import { reminderAttachment } from "@/server/db/schema";
import { getAttachmentStream } from "@/server/storage/attachments";

function normalizeEtag(tag: string): string {
  return tag.trim().replace(/^W\//, "");
}

function etagMatches(ifNoneMatchHeader: string | null, currentEtag: string | undefined): boolean {
  if (!ifNoneMatchHeader || !currentEtag) {
    return false;
  }
  const normalizedCurrent = normalizeEtag(currentEtag);
  return ifNoneMatchHeader.split(",").some((part) => {
    const trimmed = part.trim();
    return trimmed === "*" || normalizeEtag(trimmed) === normalizedCurrent;
  });
}

/** Builds a Content-Disposition value with an ASCII fallback and the UTF-8 name (RFC 6266). */
function contentDisposition(type: "inline" | "attachment", filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7e]|["\\]/g, "_");
  const encoded = encodeURIComponent(filename).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await getServerSession();
  if (!session) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { id } = await context.params;
  const rows = await db
    .select({
      storageKey: reminderAttachment.storageKey,
      filename: reminderAttachment.filename,
      contentType: reminderAttachment.contentType,
      sizeBytes: reminderAttachment.sizeBytes,
    })
    .from(reminderAttachment)
    .where(and(eq(reminderAttachment.id, id), eq(reminderAttachment.userId, session.user.id)))
    .limit(1);

  const record = rows[0];
  if (!record) {
    return new Response("Not Found", { status: 404 });
  }

  const stream = await getAttachmentStream(record.storageKey);
  if (!stream) {
    return new Response("File Not Found", { status: 404 });
  }

  if (stream.etag && etagMatches(request.headers.get("if-none-match"), stream.etag)) {
    await stream.body.cancel().catch(() => {});
    return new Response(null, {
      status: 304,
      headers: {
        ETag: stream.etag,
        "Cache-Control": "private, max-age=3600",
      },
    });
  }

  const url = new URL(request.url);
  const download = url.searchParams.get("download") === "1";
  const disposition = download ? "attachment" : "inline";

  return new Response(stream.body, {
    status: 200,
    headers: {
      "Content-Type": record.contentType,
      "Content-Disposition": contentDisposition(disposition, record.filename),
      "Content-Length": String(stream.size ?? record.sizeBytes),
      ...(stream.etag ? { ETag: stream.etag } : {}),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
