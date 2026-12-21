import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockSelectResults,
  mockInsertValues,
  mockUpdateSet,
  mockGetAttachmentObject,
  mockSendReminderEmail,
  mockSendTickleWebPush,
  mockLogger,
} = vi.hoisted(() => ({
  mockSelectResults: [] as unknown[][],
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
    from: () => chain,
    innerJoin: () => chain,
    where: () => chain,
    limit: () => promise,
  });
  return chain;
}

vi.mock("@/lib/env", () => ({
  env: {
    NEXT_PUBLIC_APP_URL: "https://hub.example.ch",
  },
}));

vi.mock("@/server/db", () => ({
  db: {
    select: () => makeQueryChain(mockSelectResults.shift() ?? []),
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
  MAX_EMAIL_ATTACHMENTS_BYTES,
} from "./dispatch";

describe("reminders dispatch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSelectResults.length = 0;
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

  it("dispatches pending due alerts with loaded attachments and branded HTML", async () => {
    const pdfBytes = new Uint8Array([37, 80, 68, 70]);
    mockSelectResults.push(
      [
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
          notifyPush: false,
        },
      ],
      [],
      [
        {
          reminderId: "rem-1",
          storageKey: "user-1/rent.pdf",
          filename: "rent.pdf",
          contentType: "application/pdf",
          sizeBytes: 4,
        },
      ],
    );
    mockGetAttachmentObject.mockResolvedValueOnce(pdfBytes);
    mockSendReminderEmail.mockResolvedValueOnce({ mode: "live", status: "sent" });

    const summary = await dispatchPendingDueAlerts({
      userId: "user-1",
      now: new Date("2026-12-24T09:00:00.000Z"),
    });

    expect(summary).toEqual({ processed: 1, emailCount: 1, pushCount: 0 });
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
    expect(mockInsertValues).toHaveBeenCalledTimes(1);
    expect(mockUpdateSet).toHaveBeenCalledTimes(1);
  });

  it("dispatches a test alert email with rendered HTML and reminder attachments", async () => {
    const imgBytes = new Uint8Array([137, 80, 78, 71]);
    mockSelectResults.push(
      [
        {
          id: "rem-2",
          userId: "user-1",
          title: "Insurance renewal",
          notes: "Check policy PDF",
          dueAt: new Date("2026-12-30T09:00:00.000Z"),
          notifyEmail: true,
          notifyPush: false,
        },
      ],
      [],
      [
        {
          storageKey: "user-1/policy.png",
          filename: "policy.png",
          contentType: "image/png",
          sizeBytes: 4,
        },
      ],
    );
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
    const sentCall = mockSendReminderEmail.mock.calls[0]?.[0] as { html?: string };
    expect(sentCall.html).toContain("Test alert");
    expect(sentCall.html).toContain("policy.png");
    expect(mockInsertValues).toHaveBeenCalledTimes(1);
  });
});
