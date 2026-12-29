import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetServerSession, mockSelectResult, mockWhere, mockGetAttachmentStream } = vi.hoisted(
  () => ({
    mockWhere: vi.fn(),
    mockGetServerSession: vi.fn(),
    mockSelectResult: [] as unknown[][],
    mockGetAttachmentStream: vi.fn(),
  }),
);

function makeQueryChain(rows: unknown[]) {
  const promise = Promise.resolve(rows);
  const chain = Object.assign(promise, {
    from: () => chain,
    where: (condition: unknown) => {
      mockWhere(condition);
      return chain;
    },
    limit: () => promise,
  });
  return chain;
}

vi.mock("@/server/auth", () => ({
  getServerSession: mockGetServerSession,
}));

vi.mock("@/server/db", () => ({
  db: {
    select: () => makeQueryChain(mockSelectResult.shift() ?? []),
  },
}));

vi.mock("@/server/storage/attachments", () => ({
  getAttachmentStream: mockGetAttachmentStream,
}));

import { GET } from "./route";

function createStream(chunks: Uint8Array[], onCancel?: () => void): ReadableStream<Uint8Array> {
  let index = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = chunks[index];
      if (!chunk) {
        controller.close();
        return;
      }
      index += 1;
      controller.enqueue(chunk);
    },
    cancel() {
      onCancel?.();
    },
  });
}

describe("GET /api/reminders/attachments/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSelectResult.length = 0;
  });

  it("returns 401 when unauthenticated", async () => {
    mockGetServerSession.mockResolvedValueOnce(null);

    const response = await GET(
      new Request("https://hub.example.ch/api/reminders/attachments/att-1"),
      {
        params: Promise.resolve({ id: "att-1" }),
      },
    );

    expect(response.status).toBe(401);
  });

  it("streams attachment body directly with Content-Length and ETag on 200", async () => {
    const pdfPayload = new TextEncoder().encode("%PDF-1.4\nhello");
    mockGetServerSession.mockResolvedValueOnce({ user: { id: "user-1" } });
    mockSelectResult.push([
      {
        storageKey: "user-1/rem-1/bill.pdf",
        filename: 'bill "2026".pdf',
        contentType: "application/pdf",
        sizeBytes: pdfPayload.byteLength,
      },
    ]);
    mockGetAttachmentStream.mockResolvedValueOnce({
      body: createStream([pdfPayload]),
      size: pdfPayload.byteLength,
      etag: '"etag-abc123"',
    });

    const response = await GET(
      new Request("https://hub.example.ch/api/reminders/attachments/att-1?download=1"),
      { params: Promise.resolve({ id: "att-1" }) },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("content-length")).toBe(String(pdfPayload.byteLength));
    expect(response.headers.get("etag")).toBe('"etag-abc123"');
    expect(response.headers.get("content-disposition")).toBe(
      "attachment; filename=\"bill _2026_.pdf\"; filename*=UTF-8''bill%20%222026%22.pdf",
    );
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("cache-control")).toBe("private, max-age=3600");
    expect(await response.text()).toBe("%PDF-1.4\nhello");
  });

  it("serves names outside Latin-1 and only queries the signed-in user's rows", async () => {
    mockGetServerSession.mockResolvedValueOnce({ user: { id: "user-1" } });
    mockSelectResult.push([
      {
        storageKey: "user-1/rem-1/att-1.pdf",
        filename: "scontrino – 'luglio' €(1).pdf",
        contentType: "application/pdf",
        sizeBytes: 1,
      },
    ]);
    mockGetAttachmentStream.mockResolvedValueOnce({ body: createStream([new Uint8Array([1])]) });

    const response = await GET(
      new Request("https://hub.example.ch/api/reminders/attachments/att-1"),
      { params: Promise.resolve({ id: "att-1" }) },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toBe(
      "inline; filename=\"scontrino _ 'luglio' _(1).pdf\"; " +
        "filename*=UTF-8''scontrino%20%E2%80%93%20%27luglio%27%20%E2%82%AC%281%29.pdf",
    );
    const condition = new PgDialect().sqlToQuery(mockWhere.mock.calls[0]?.[0] as SQL);
    expect(condition.sql).toContain('"reminder_attachment"."user_id" = $2');
    expect(condition.params).toEqual(["att-1", "user-1"]);
  });

  it("returns 304 Not Modified and cancels the R2 stream when If-None-Match matches ETag", async () => {
    const onCancel = vi.fn();
    mockGetServerSession.mockResolvedValueOnce({ user: { id: "user-1" } });
    mockSelectResult.push([
      {
        storageKey: "user-1/rem-1/bill.pdf",
        filename: "bill.pdf",
        contentType: "application/pdf",
        sizeBytes: 14,
      },
    ]);
    mockGetAttachmentStream.mockResolvedValueOnce({
      body: createStream([new Uint8Array([1, 2, 3])], onCancel),
      size: 14,
      etag: 'W/"e-1940f0"',
    });

    const response = await GET(
      new Request("https://hub.example.ch/api/reminders/attachments/att-1", {
        headers: { "if-none-match": '"other", W/"e-1940f0"' },
      }),
      { params: Promise.resolve({ id: "att-1" }) },
    );

    expect(response.status).toBe(304);
    expect(response.headers.get("etag")).toBe('W/"e-1940f0"');
    expect(response.headers.get("cache-control")).toBe("private, max-age=3600");
    expect(response.body).toBeNull();
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("returns 404 when the attachment record or object does not exist", async () => {
    mockGetServerSession.mockResolvedValueOnce({ user: { id: "user-1" } });
    mockSelectResult.push([]);

    const missingRow = await GET(
      new Request("https://hub.example.ch/api/reminders/attachments/missing"),
      { params: Promise.resolve({ id: "missing" }) },
    );
    expect(missingRow.status).toBe(404);

    mockGetServerSession.mockResolvedValueOnce({ user: { id: "user-1" } });
    mockSelectResult.push([
      {
        storageKey: "user-1/rem-1/missing.pdf",
        filename: "missing.pdf",
        contentType: "application/pdf",
        sizeBytes: 100,
      },
    ]);
    mockGetAttachmentStream.mockResolvedValueOnce(null);

    const missingObject = await GET(
      new Request("https://hub.example.ch/api/reminders/attachments/missing-obj"),
      { params: Promise.resolve({ id: "missing-obj" }) },
    );
    expect(missingObject.status).toBe(404);
  });
});
