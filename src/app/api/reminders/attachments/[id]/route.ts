import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";

import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { reminderAttachment } from "@/server/db/schema";
import { getAttachmentObject } from "@/server/storage/attachments";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { id } = await context.params;
  const rows = await db
    .select()
    .from(reminderAttachment)
    .where(and(eq(reminderAttachment.id, id), eq(reminderAttachment.userId, session.user.id)))
    .limit(1);

  const record = rows[0];
  if (!record) {
    return new Response("Not Found", { status: 404 });
  }

  const bytes = await getAttachmentObject(record.storageKey);
  if (!bytes) {
    return new Response("File Not Found", { status: 404 });
  }

  const url = new URL(request.url);
  const download = url.searchParams.get("download") === "1";
  const safeName = record.filename.replace(/["\\\r\n]/g, "_");
  const disposition = download ? "attachment" : "inline";
  const bodyBuffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;

  return new Response(bodyBuffer, {
    status: 200,
    headers: {
      "Content-Type": record.contentType,
      "Content-Disposition": `${disposition}; filename="${safeName}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
