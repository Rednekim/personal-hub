import { beforeEach, describe, expect, it, vi } from "vitest";

const getSessionMock = vi.fn();
const headersMock = vi.fn();
const revalidatePathMock = vi.fn();
const returningMock = vi.fn();
const onConflictDoNothingMock = vi.fn(() => ({ returning: returningMock }));
const valuesMock = vi.fn(() => ({ onConflictDoNothing: onConflictDoNothingMock }));
const insertMock = vi.fn(() => ({ values: valuesMock }));

vi.mock("next/headers", () => ({
  headers: headersMock,
}));

vi.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}));

vi.mock("@/server/auth", () => ({
  auth: {
    api: {
      getSession: getSessionMock,
    },
  },
}));

vi.mock("@/server/db", () => ({
  db: {
    insert: insertMock,
  },
}));

vi.mock("@/server/logger", () => ({
  logger: {
    error: vi.fn(),
  },
}));

vi.mock("./dispatch", () => ({
  dispatchPendingDueAlerts: vi.fn(),
  dispatchTestNotificationForReminder: vi.fn(),
}));

describe("savePushSubscriptionAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    headersMock.mockResolvedValue(new Headers());
  });

  it("returns alreadyRegistered false when inserting a new device subscription", async () => {
    getSessionMock.mockResolvedValue({ user: { id: "user-1" } });
    returningMock.mockResolvedValue([{ id: "sub-1" }]);

    const { savePushSubscriptionAction } = await import("./actions");
    const result = await savePushSubscriptionAction({
      endpoint: "https://push.personalhub.local/browser-preview/device-1",
      p256dh: "local-preview-p256dh",
      auth: "local-preview-auth",
      userAgent: "Chrome",
    });

    expect(result).toEqual({
      ok: true,
      data: { saved: true, alreadyRegistered: false },
    });
    expect(revalidatePathMock).toHaveBeenCalledWith("/reminders");
  });

  it("returns alreadyRegistered true when the endpoint already exists for the user", async () => {
    getSessionMock.mockResolvedValue({ user: { id: "user-1" } });
    returningMock.mockResolvedValue([]);

    const { savePushSubscriptionAction } = await import("./actions");
    const result = await savePushSubscriptionAction({
      endpoint: "https://push.personalhub.local/browser-preview/device-1",
      p256dh: "local-preview-p256dh",
      auth: "local-preview-auth",
    });

    expect(result).toEqual({
      ok: true,
      data: { saved: true, alreadyRegistered: true },
    });
    expect(revalidatePathMock).toHaveBeenCalledWith("/reminders");
  });

  it("rejects unauthenticated requests and invalid endpoints", async () => {
    getSessionMock.mockResolvedValue(null);
    const { savePushSubscriptionAction } = await import("./actions");

    const unauth = await savePushSubscriptionAction({
      endpoint: "https://push.personalhub.local/browser-preview/device-1",
      p256dh: "k",
      auth: "a",
    });
    expect(unauth).toEqual({ ok: false, error: "Authentication required." });

    getSessionMock.mockResolvedValue({ user: { id: "user-1" } });
    const invalid = await savePushSubscriptionAction({
      endpoint: "not-a-url",
      p256dh: "k",
      auth: "a",
    });
    expect(invalid).toEqual({ ok: false, error: "Invalid push subscription details." });
    expect(insertMock).not.toHaveBeenCalled();
  });
});
