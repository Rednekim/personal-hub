import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockEnv, mockSend, mockResendCtor, mockLogger } = vi.hoisted(() => ({
  mockEnv: {
    RESEND_API_KEY: undefined as string | undefined,
    EMAIL_FROM: undefined as string | undefined,
  },
  mockSend: vi.fn(),
  mockResendCtor: vi.fn(),
  mockLogger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("@/lib/env", () => ({ env: mockEnv }));
vi.mock("@/server/logger", () => ({ logger: mockLogger }));
vi.mock("resend", () => ({
  Resend: class MockResend {
    emails = { send: mockSend };
    constructor(apiKey: string) {
      mockResendCtor(apiKey);
    }
  },
}));

import { DEFAULT_EMAIL_FROM, sendReminderEmail } from "./email";

describe("sendReminderEmail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEnv.RESEND_API_KEY = undefined;
    mockEnv.EMAIL_FROM = undefined;
  });

  it("falls back to preview mode when RESEND_API_KEY is unset", async () => {
    const outcome = await sendReminderEmail({
      to: "user@example.com",
      subject: "Reminder: Rent",
      text: "Rent is due tomorrow.",
    });

    expect(outcome).toEqual({ mode: "preview", status: "logged" });
    expect(mockResendCtor).not.toHaveBeenCalled();
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("sends via Resend SDK with default sender, idempotency key, and logs the email ID", async () => {
    mockEnv.RESEND_API_KEY = "re_test_key";
    mockSend.mockResolvedValue({ data: { id: "em_123" }, error: null });

    const outcome = await sendReminderEmail({
      to: "user@example.com",
      subject: "Reminder: Rent",
      text: "Rent is due tomorrow.",
      idempotencyKey: "reminder-alert/alert-1",
    });

    expect(outcome).toEqual({ mode: "live", status: "sent" });
    expect(mockResendCtor).toHaveBeenCalledWith("re_test_key");
    expect(mockSend).toHaveBeenCalledWith(
      {
        from: DEFAULT_EMAIL_FROM,
        to: ["user@example.com"],
        subject: "Reminder: Rent",
        text: "Rent is due tomorrow.",
      },
      { idempotencyKey: "reminder-alert/alert-1" },
    );
    expect(mockLogger.info).toHaveBeenCalledWith("notifications.email_sent", { id: "em_123" });
  });

  it("returns failed when the Resend SDK returns an error object", async () => {
    mockEnv.RESEND_API_KEY = "re_test_key";
    mockEnv.EMAIL_FROM = "PersonalHub <reminders@mail.example.com>";
    mockSend.mockResolvedValue({
      data: null,
      error: { name: "validation_error", message: "Invalid domain", statusCode: 403 },
    });

    const outcome = await sendReminderEmail({
      to: "user@example.com",
      subject: "Reminder: Rent",
      text: "Rent is due tomorrow.",
    });

    expect(outcome).toEqual({ mode: "live", status: "failed" });
    expect(mockLogger.warn).toHaveBeenCalledWith("notifications.email_error", {
      name: "validation_error",
      message: "Invalid domain",
      statusCode: 403,
    });
  });

  it("passes html and attachments through to the Resend SDK when provided", async () => {
    mockEnv.RESEND_API_KEY = "re_test_key";
    mockSend.mockResolvedValue({ data: { id: "em_456" }, error: null });
    const bytes = new Uint8Array([1, 2, 3]);

    const outcome = await sendReminderEmail({
      to: "user@example.com",
      subject: "Reminder: Bill",
      text: "Bill is due tomorrow.",
      html: "<p>Bill is due tomorrow.</p>",
      attachments: [
        {
          filename: "bill.pdf",
          content: bytes,
          contentType: "application/pdf",
        },
      ],
    });

    expect(outcome).toEqual({ mode: "live", status: "sent" });
    expect(mockSend).toHaveBeenCalledWith(
      {
        from: DEFAULT_EMAIL_FROM,
        to: ["user@example.com"],
        subject: "Reminder: Bill",
        text: "Bill is due tomorrow.",
        html: "<p>Bill is due tomorrow.</p>",
        attachments: [
          {
            filename: "bill.pdf",
            content: bytes,
            contentType: "application/pdf",
          },
        ],
      },
      undefined,
    );
  });

  it("reuses the cached Resend client for the same API key and rebuilds on key rotation", async () => {
    mockEnv.RESEND_API_KEY = "re_cached_key";
    mockSend.mockResolvedValue({ data: { id: "em_cache" }, error: null });

    await sendReminderEmail({
      to: "user@example.com",
      subject: "First",
      text: "One",
    });
    await sendReminderEmail({
      to: "user@example.com",
      subject: "Second",
      text: "Two",
    });

    expect(mockResendCtor).toHaveBeenCalledTimes(1);
    expect(mockResendCtor).toHaveBeenCalledWith("re_cached_key");

    mockEnv.RESEND_API_KEY = "re_rotated_key";
    await sendReminderEmail({
      to: "user@example.com",
      subject: "Third",
      text: "Three",
    });

    expect(mockResendCtor).toHaveBeenCalledTimes(2);
    expect(mockResendCtor).toHaveBeenLastCalledWith("re_rotated_key");
  });

  it("treats a reused idempotency key as already sent, and a concurrent one as failed", async () => {
    mockEnv.RESEND_API_KEY = "re_test_key";
    const input = { to: "user@example.com", subject: "Rent", text: "Due" };

    mockSend.mockResolvedValueOnce({ data: null, error: { name: "invalid_idempotent_request" } });
    expect(await sendReminderEmail(input)).toEqual({ mode: "live", status: "sent" });

    mockSend.mockResolvedValueOnce({
      data: null,
      error: { name: "concurrent_idempotent_requests" },
    });
    expect(await sendReminderEmail(input)).toEqual({ mode: "live", status: "failed" });
  });
});
