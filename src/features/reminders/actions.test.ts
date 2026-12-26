import { beforeEach, describe, expect, it, vi } from "vitest";

const getSessionMock = vi.fn();
const headersMock = vi.fn();
const revalidatePathMock = vi.fn();
const returningMock = vi.fn();
const onConflictDoNothingMock = vi.fn(() => ({ returning: returningMock }));
const valuesMock = vi.fn(() => ({ onConflictDoNothing: onConflictDoNothingMock }));
const insertMock = vi.fn(() => ({ values: valuesMock }));
const deleteReturningMock = vi.fn();
const deleteWhereMock = vi.fn(() => ({ returning: deleteReturningMock }));
const deleteMock = vi.fn(() => ({ where: deleteWhereMock }));
const updateReturningMock = vi.fn();
const updateWhereMock = vi.fn(() => ({ returning: updateReturningMock }));
const updateSetMock = vi.fn(() => ({ where: updateWhereMock }));
const updateMock = vi.fn(() => ({ set: updateSetMock }));
const deleteAttachmentObjectMock = vi.fn();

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
  getServerSession: getSessionMock,
}));

vi.mock("@/server/db", () => ({
  db: {
    insert: insertMock,
    delete: deleteMock,
    update: updateMock,
  },
}));

vi.mock("@/server/logger", () => ({
  logger: {
    error: vi.fn(),
  },
}));

vi.mock("@/server/storage/attachments", () => ({
  putAttachmentObject: vi.fn(),
  deleteAttachmentObject: deleteAttachmentObjectMock,
}));

vi.mock("./dispatch", () => ({
  dispatchPendingDueAlerts: vi.fn(),
  dispatchTestNotificationForReminder: vi.fn(),
}));

describe("reminders actions", () => {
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

  it("returns a validation error instead of 500 when alertsJson is malformed", async () => {
    getSessionMock.mockResolvedValue({ user: { id: "user-1" } });
    const { createReminderAction } = await import("./actions");

    const formData = new FormData();
    formData.set("title", "Passport renewal");
    formData.set("kind", "deadline");
    formData.set("dueDate", "2027-02-20");
    formData.set("alertsJson", "{not valid json");

    const result = await createReminderAction(formData);
    expect(result).toEqual({ ok: false, error: "Invalid alert schedule payload." });
    expect(insertMock).not.toHaveBeenCalled();
  });

  it("validates inputs with Zod across toggle, delete, attachment delete, and test notification actions", async () => {
    getSessionMock.mockResolvedValue({ user: { id: "user-1", email: "user@example.ch" } });
    const {
      toggleReminderStatusAction,
      deleteReminderAction,
      deleteAttachmentAction,
      sendTestNotificationAction,
    } = await import("./actions");

    expect(await toggleReminderStatusAction({ id: "   ", status: "completed" })).toEqual({
      ok: false,
      error: "Invalid reminder status update.",
    });
    expect(await deleteReminderAction({ id: "" })).toEqual({
      ok: false,
      error: "Invalid reminder ID.",
    });
    expect(await deleteAttachmentAction({ id: "" })).toEqual({
      ok: false,
      error: "Invalid attachment ID.",
    });
    expect(await sendTestNotificationAction({ reminderId: "  " })).toEqual({
      ok: false,
      error: "Invalid reminder ID.",
    });
    expect(updateMock).not.toHaveBeenCalled();
    expect(deleteMock).not.toHaveBeenCalled();
  });

  it("deletes attachment row with returning storageKey and purges R2 object in one DB round-trip", async () => {
    getSessionMock.mockResolvedValue({ user: { id: "user-1" } });
    deleteReturningMock.mockResolvedValue([{ storageKey: "user-1/rem-1/att-1.pdf" }]);
    const { deleteAttachmentAction } = await import("./actions");

    const result = await deleteAttachmentAction({ id: "att-1" });
    expect(result).toEqual({ ok: true, data: { id: "att-1" } });
    expect(deleteMock).toHaveBeenCalledTimes(1);
    expect(deleteAttachmentObjectMock).toHaveBeenCalledWith("user-1/rem-1/att-1.pdf");
    expect(revalidatePathMock).toHaveBeenCalledWith("/reminders");
  });
});
