import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  notificationLog,
  pushSubscription,
  reminder,
  reminderAlert,
  reminderAttachment,
} from "@/server/db/schema";

const {
  mockTableRows,
  mockLimitCalls,
  mockInsertValues,
  mockUpdateSet,
  mockDeleteWhere,
  mockWhere,
  mockGetAttachmentObject,
  mockSendReminderEmail,
  mockSendTickleWebPush,
  mockLogger,
} = vi.hoisted(() => ({
  mockTableRows: new Map<unknown, unknown[]>(),
  mockLimitCalls: [] as number[],
  mockInsertValues: vi.fn(),
  mockUpdateSet: vi.fn(),
  mockDeleteWhere: vi.fn(),
  mockWhere: vi.fn(),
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
    where: (condition: unknown) => {
      mockWhere(condition);
      return chain;
    },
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
    batch: () => Promise.resolve([]),
    delete: () => ({
      where: (condition: unknown) => {
        mockDeleteWhere(condition);
        return Promise.resolve();
      },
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

function dueRow(n: number) {
  return {
    alertId: `alert-${n}`,
    reminderId: `rem-${n}`,
    userId: "user-1",
    userEmail: "user@example.ch",
    reminderTitle: `Reminder ${n}`,
    reminderNotes: "",
    dueAt: new Date("2026-12-25T09:00:00.000Z"),
    offsetValue: 1,
    offsetUnit: "days",
    timeZone: null,
    locale: "en",
    notifyEmail: true,
    notifyPush: true,
  };
}

const now = new Date("2026-12-24T09:00:00.000Z");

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

  it("caps due alerts per run, loads attachments just-in-time, and batches log inserts", async () => {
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
        offsetValue: 1,
        offsetUnit: "days",
        timeZone: null,
        locale: "en",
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

    expect(summary).toEqual({ processed: 1, failed: 0, emailCount: 1, pushCount: 2 });
    expect(mockLimitCalls).toContain(MAX_DUE_ALERTS_PER_RUN);
    expect(events).toEqual(["load-attachment", "send-email"]);
    expect(mockSendReminderEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "user@example.ch",
        subject: expect.stringMatching(/^Reminder: Rent payment · .+ \(1 day before\)$/),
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
        offsetValue: 1,
        offsetUnit: "days",
        timeZone: null,
        locale: "en",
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
        offsetValue: 1,
        offsetUnit: "days",
        timeZone: null,
        locale: "en",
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

    expect(summary).toEqual({ processed: 2, failed: 0, emailCount: 1, pushCount: 1 });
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
        timeZone: null,
        locale: "en",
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
        subject: expect.stringMatching(/^Test alert: Insurance renewal · /),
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

  it("counts only successful pushes and reports gone devices", async () => {
    const outcome = await deliverReminderNotification(
      {
        alertId: "alert-9",
        reminderId: "rem-9",
        userId: "user-1",
        userEmail: "user@example.ch",
        reminderTitle: "Tax filing",
        reminderNotes: "",
        dueAt: new Date("2026-12-30T09:00:00.000Z"),
        alert: { offsetValue: 1, offsetUnit: "weeks" },
        timeZone: null,
        locale: "en",
        notifyEmail: false,
        notifyPush: true,
        pushEndpoints: [
          "https://ok.push.test/1",
          "https://fail.push.test/2",
          "https://gone.push.test/3",
          "https://push.personalhub.local/browser-preview/device-1",
        ],
      },
      {
        sendEmail: vi.fn(),
        sendPush: async (endpoint) => {
          if (endpoint.includes("fail")) {
            throw new Error("Push timeout");
          }
          return { mode: "live", status: endpoint.includes("gone") ? "gone" : "sent" };
        },
      },
    );

    expect(outcome).toMatchObject({
      pushCount: 1,
      complete: true,
      goneEndpoints: ["https://gone.push.test/3"],
    });
    expect(outcome.logs.map((e) => `${e.recipient}:${e.status}`)).toEqual([
      "ok.push.test:sent",
      "fail.push.test:failed",
      "gone.push.test:failed",
    ]);
  });

  it("leaves a failed email unsent and retries only that channel", async () => {
    mockTableRows.set(reminderAlert, [dueRow(1)]);
    mockTableRows.set(pushSubscription, [
      { userId: "user-1", endpoint: "https://push.example.com/sub-1" },
    ]);
    mockSendTickleWebPush.mockResolvedValue({ mode: "live", status: "sent" });
    mockSendReminderEmail.mockResolvedValueOnce({ mode: "live", status: "failed" });

    expect(await dispatchPendingDueAlerts({ now })).toMatchObject({ processed: 0, failed: 1 });
    expect(mockUpdateSet).not.toHaveBeenCalled();

    mockTableRows.set(notificationLog, [
      { alertId: "alert-1", channel: "push", status: "sent", createdAt: now },
    ]);
    mockSendReminderEmail.mockResolvedValueOnce({ mode: "live", status: "sent" });

    expect(await dispatchPendingDueAlerts({ now })).toMatchObject({ processed: 1, failed: 0 });
    expect(mockSendTickleWebPush).toHaveBeenCalledTimes(1);
    expect(mockUpdateSet).toHaveBeenCalledWith({ sentAt: now });
  });

  it("closes an alert only after 24 hours of failed attempts", async () => {
    mockTableRows.set(reminderAlert, [dueRow(1)]);
    mockSendReminderEmail.mockResolvedValue({ mode: "live", status: "failed" });

    // A first failure never closes it, however old its trigger time is.
    await dispatchPendingDueAlerts({ now });
    expect(mockUpdateSet).not.toHaveBeenCalled();

    mockTableRows.set(notificationLog, [
      {
        alertId: "alert-1",
        channel: "email",
        status: "failed",
        createdAt: new Date("2026-12-23T08:00:00.000Z"),
      },
    ]);
    expect(await dispatchPendingDueAlerts({ now })).toMatchObject({ processed: 0, failed: 1 });
    expect(mockUpdateSet).toHaveBeenCalledWith({ sentAt: now });
    expect(mockLogger.error).toHaveBeenCalledWith(
      "reminders.alert_gave_up",
      expect.objectContaining({ alertIds: ["alert-1"] }),
    );
  });

  it("filters out recently failed alerts in the query, before the limit", async () => {
    await dispatchPendingDueAlerts({ now });

    const condition = new PgDialect().sqlToQuery(mockWhere.mock.calls[0]?.[0] as SQL);
    expect(condition.sql).toContain(
      'not exists (select 1 from "notification_log" where ("notification_log"."alert_id" = "reminder_alert"."id"',
    );
    expect(condition.params).toContain("failed");
    expect(condition.params).toContain("2026-12-24T08:00:00.000Z");
  });

  it("stops taking alerts when the run would pass its request budget", async () => {
    mockTableRows.set(
      reminderAlert,
      Array.from({ length: MAX_DUE_ALERTS_PER_RUN }, (_, n) => dueRow(n)),
    );
    mockTableRows.set(
      pushSubscription,
      [1, 2, 3].map((n) => ({ userId: "user-1", endpoint: `https://push.example.com/${n}` })),
    );
    mockSendReminderEmail.mockResolvedValue({ mode: "live", status: "sent" });
    mockSendTickleWebPush.mockResolvedValue({ mode: "live", status: "sent" });

    // 5 fixed requests, then 1 email, 3 pushes and 1 write per alert.
    expect(await dispatchPendingDueAlerts({ now })).toMatchObject({ processed: 7 });
  });

  it("deletes a subscription the push service no longer knows", async () => {
    mockTableRows.set(reminderAlert, [{ ...dueRow(1), notifyEmail: false }]);
    mockTableRows.set(pushSubscription, [
      { userId: "user-1", endpoint: "https://push.example.com/gone" },
    ]);
    mockSendTickleWebPush.mockResolvedValue({ mode: "live", status: "gone" });

    expect(await dispatchPendingDueAlerts({ now })).toMatchObject({ processed: 1, pushCount: 0 });
    const condition = new PgDialect().sqlToQuery(mockDeleteWhere.mock.calls[0]?.[0] as SQL);
    expect(condition.params).toEqual(["https://push.example.com/gone"]);
  });

  it("skips an attachment that storage cannot read and still sends", async () => {
    mockGetAttachmentObject.mockRejectedValueOnce(new Error("R2 unavailable"));

    expect(
      await loadEmailAttachments([
        { storageKey: "u/a.pdf", filename: "a.pdf", contentType: "application/pdf", sizeBytes: 1 },
      ]),
    ).toEqual({ attachments: [], skippedFilenames: ["a.pdf"] });
  });
});
