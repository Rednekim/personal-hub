import { beforeEach, describe, expect, it, vi } from "vitest";

import { pushSubscription, reminder, reminderAlert, reminderAttachment } from "@/server/db/schema";

const {
  mockTableRows,
  mockLimitCalls,
  mockInsertValues,
  mockUpdateSet,
  mockGetAttachmentObject,
  mockSendReminderEmail,
  mockSendTickleWebPush,
  mockLogger,
} = vi.hoisted(() => ({
  mockTableRows: new Map<unknown, unknown[]>(),
  mockLimitCalls: [] as number[],
  mockInsertValues: vi.fn(),
  mockUpdateSet: vi.fn(),
  mockGetAttachmentObject: vi.fn(),
  mockSendReminderEmail: vi.fn(),
  mockSendTickleWebPush: vi.fn(),
  mockLogger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

function makeQueryChain(rows: unknown[]) {
  const promise = Promise.resolve(rows);
  const chain = Object.assign(promise, {
    innerJoin: () => chain,
    where: () => chain,
    orderBy: () => chain,
    limit: (n: number) => {
      mockLimitCalls.push(n);
      return promise;
    },
  });
  return chain;
}

function makeSelectChain() {
  return {
    from: (table: unknown) => makeQueryChain(mockTableRows.get(table) ?? []),
  };
}

vi.mock("@/lib/env", () => ({
  env: {
    NEXT_PUBLIC_APP_URL: "https://hub.example.ch",
  },
}));

vi.mock("@/server/db", () => ({
  db: {
    select: () => makeSelectChain(),
    insert: () => ({
      values: mockInsertValues,
    }),
    update: () => ({
      set: (values: unknown) => ({
        where: () => {
          mockUpdateSet(values);
          return Promise.resolve();
        },
      }),
    }),
  },
}));

vi.mock("@/server/logger", () => ({ logger: mockLogger }));
vi.mock("@/server/notifications/email", () => ({
  sendReminderEmail: mockSendReminderEmail,
}));
vi.mock("@/server/notifications/web-push", () => ({
  sendTickleWebPush: mockSendTickleWebPush,
}));
vi.mock("@/server/storage/attachments", () => ({
  getAttachmentObject: mockGetAttachmentObject,
}));

import {
  dispatchPendingDueAlerts,
  dispatchTestNotificationForReminder,
  loadEmailAttachments,
  MAX_DUE_ALERTS_PER_RUN,
  MAX_EMAIL_ATTACHMENTS_BYTES,
} from "./dispatch";
import { deliverReminderNotification } from "./service";

describe("reminders dispatch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTableRows.clear();
    mockLimitCalls.length = 0;
  });

  it("loads attachments up to the 15 MB cap and skips oversized or missing objects", async () => {
    const smallBytes = new Uint8Array([1, 2, 3, 4]);
    mockGetAttachmentObject.mockResolvedValueOnce(smallBytes).mockResolvedValueOnce(null);

    const result = await loadEmailAttachments([
      {
        storageKey: "u1/bill.pdf",
        filename: "bill.pdf",
        contentType: "application/pdf",
        sizeBytes: 4,
      },
      {
        storageKey: "u1/huge.pdf",
        filename: "huge.pdf",
        contentType: "application/pdf",
        sizeBytes: MAX_EMAIL_ATTACHMENTS_BYTES,
      },
      {
        storageKey: "u1/missing.png",
        filename: "missing.png",
        contentType: "image/png",
        sizeBytes: 120,
      },
    ]);

    expect(result.attachments).toEqual([
      {
        filename: "bill.pdf",
        content: smallBytes,
        contentType: "application/pdf",
      },
    ]);
    expect(result.skippedFilenames).toEqual(["huge.pdf", "missing.png"]);
  });

  it("caps due alerts at 50 per run, loads attachments just-in-time, and batches log inserts", async () => {
    const pdfBytes = new Uint8Array([37, 80, 68, 70]);
    const events: string[] = [];

    mockTableRows.set(reminderAlert, [
      {
        alertId: "alert-1",
        reminderId: "rem-1",
        userId: "user-1",
        userEmail: "user@example.ch",
        reminderTitle: "Rent payment",
        reminderNotes: "Transfer CHF 1800",
        dueAt: new Date("2026-12-25T09:00:00.000Z"),
        alertLabel: "1 day before",
        notifyEmail: true,
        notifyPush: true,
      },
    ]);
    mockTableRows.set(pushSubscription, [
      { userId: "user-1", endpoint: "https://push.example.com/sub-1" },
      { userId: "user-1", endpoint: "https://push.example.com/sub-2" },
    ]);
    mockTableRows.set(reminderAttachment, [
      {
        reminderId: "rem-1",
        storageKey: "user-1/rent.pdf",
        filename: "rent.pdf",
        contentType: "application/pdf",
        sizeBytes: 4,
      },
    ]);

    mockGetAttachmentObject.mockImplementationOnce(async () => {
      events.push("load-attachment");
      return pdfBytes;
    });
    mockSendReminderEmail.mockImplementationOnce(async () => {
      events.push("send-email");
      return { mode: "live", status: "sent" };
    });
    mockSendTickleWebPush.mockResolvedValue({ mode: "live", status: "sent" });

    const summary = await dispatchPendingDueAlerts({
      userId: "user-1",
      now: new Date("2026-12-24T09:00:00.000Z"),
    });

    expect(summary).toEqual({ processed: 1, emailCount: 1, pushCount: 2 });
    expect(mockLimitCalls).toContain(MAX_DUE_ALERTS_PER_RUN);
    expect(events).toEqual(["load-attachment", "send-email"]);
    expect(mockSendReminderEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "user@example.ch",
        subject: "Reminder: Rent payment (1 day before)",
        idempotencyKey: "reminder-alert/alert-1",
        attachments: [
          {
            filename: "rent.pdf",
            content: pdfBytes,
            contentType: "application/pdf",
          },
        ],
      }),
    );
    const sentCall = mockSendReminderEmail.mock.calls[0]?.[0] as { html?: string };
    expect(sentCall.html).toContain("https://hub.example.ch/icons/icon-192.png");
    expect(sentCall.html).toContain("rent.pdf");
    // 1 email + 2 push logs written in a single batched insert statement.
    expect(mockInsertValues).toHaveBeenCalledTimes(1);
    const insertedBatch = mockInsertValues.mock.calls[0]?.[0] as unknown[];
    expect(insertedBatch).toHaveLength(3);
    expect(mockUpdateSet).toHaveBeenCalledTimes(1);
  });

  it("defers loading attachments until each reminder's email is sent (no upfront batch buffering)", async () => {
    const timeline: string[] = [];
    const bytesA = new Uint8Array([1]);
    const bytesB = new Uint8Array([2]);

    mockTableRows.set(reminderAlert, [
      {
        alertId: "alert-a",
        reminderId: "rem-a",
        userId: "user-1",
        userEmail: "user@example.ch",
        reminderTitle: "First reminder",
        reminderNotes: "",
        dueAt: new Date("2026-12-25T09:00:00.000Z"),
        alertLabel: "1 day before",
        notifyEmail: true,
        notifyPush: false,
      },
      {
        alertId: "alert-b",
        reminderId: "rem-b",
        userId: "user-1",
        userEmail: "user@example.ch",
        reminderTitle: "Second reminder",
        reminderNotes: "",
        dueAt: new Date("2026-12-26T09:00:00.000Z"),
        alertLabel: "1 day before",
        notifyEmail: false,
        notifyPush: true,
      },
    ]);
    mockTableRows.set(pushSubscription, []);
    mockTableRows.set(reminderAttachment, [
      {
        reminderId: "rem-a",
        storageKey: "user-1/a.pdf",
        filename: "a.pdf",
        contentType: "application/pdf",
        sizeBytes: 1,
      },
    ]);

    mockGetAttachmentObject.mockImplementation(async (key: string) => {
      timeline.push(`load:${key}`);
      return key.endsWith("a.pdf") ? bytesA : bytesB;
    });
    mockSendReminderEmail.mockImplementation(async () => {
      timeline.push("send-email");
      return { mode: "live", status: "sent" };
    });

    const summary = await dispatchPendingDueAlerts({
      now: new Date("2026-12-24T09:00:00.000Z"),
    });

    expect(summary).toEqual({ processed: 2, emailCount: 1, pushCount: 1 });
    expect(timeline).toEqual(["load:user-1/a.pdf", "send-email"]);
    expect(mockGetAttachmentObject).toHaveBeenCalledTimes(1);
  });

  it("dispatches a test alert email with rendered HTML and reminder attachments via shared helper", async () => {
    const imgBytes = new Uint8Array([137, 80, 78, 71]);
    mockTableRows.set(reminder, [
      {
        id: "rem-2",
        title: "Insurance renewal",
        notes: "Check policy PDF",
        dueAt: new Date("2026-12-30T09:00:00.000Z"),
        notifyEmail: true,
        notifyPush: false,
      },
    ]);
    mockTableRows.set(pushSubscription, []);
    mockTableRows.set(reminderAttachment, [
      {
        storageKey: "user-1/policy.png",
        filename: "policy.png",
        contentType: "image/png",
        sizeBytes: 4,
      },
    ]);
    mockGetAttachmentObject.mockResolvedValueOnce(imgBytes);
    mockSendReminderEmail.mockResolvedValueOnce({ mode: "live", status: "sent" });

    const summary = await dispatchTestNotificationForReminder({
      userId: "user-1",
      userEmail: "user@example.ch",
      reminderId: "rem-2",
    });

    expect(summary).toEqual({ emailCount: 1, pushCount: 0 });
    expect(mockSendReminderEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "user@example.ch",
        subject: "Test alert: Insurance renewal",
        attachments: [
          {
            filename: "policy.png",
            content: imgBytes,
            contentType: "image/png",
          },
        ],
      }),
    );
    const sentCall = mockSendReminderEmail.mock.calls[0]?.[0] as {
      html?: string;
      idempotencyKey?: string;
    };
    expect(sentCall.html).toContain("Test alert");
    expect(sentCall.html).toContain("policy.png");
    expect(sentCall.idempotencyKey).toBeUndefined();
    expect(mockInsertValues).toHaveBeenCalledTimes(1);
  });

  it("deliverReminderNotification records failed push when an endpoint rejects", async () => {
    const recordLogs = vi.fn();
    const outcome = await deliverReminderNotification(
      {
        alertId: "alert-9",
        reminderId: "rem-9",
        userId: "user-1",
        userEmail: "user@example.ch",
        reminderTitle: "Tax filing",
        reminderNotes: "",
        dueAt: new Date("2026-12-30T09:00:00.000Z"),
        alertLabel: "1 week before",
        notifyEmail: false,
        notifyPush: true,
        pushEndpoints: ["https://ok.push.test/1", "https://fail.push.test/2"],
      },
      {
        sendEmail: vi.fn(),
        sendPush: async (endpoint) => {
          if (endpoint.includes("fail")) {
            throw new Error("Push timeout");
          }
          return { mode: "live", status: "sent" };
        },
        recordLogs,
      },
    );

    expect(outcome).toEqual({ emailCount: 0, pushCount: 2 });
    expect(recordLogs).toHaveBeenCalledTimes(1);
    const entries = recordLogs.mock.calls[0]?.[0] as Array<{ recipient: string; status: string }>;
    expect(entries.map((e) => ({ recipient: e.recipient, status: e.status }))).toEqual([
      { recipient: "ok.push.test", status: "sent" },
      { recipient: "fail.push.test", status: "failed" },
    ]);
  });
});
