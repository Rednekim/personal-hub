import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
const updateWhereMock = vi.fn();
const updateSetMock = vi.fn(() => ({ where: updateWhereMock }));
const updateMock = vi.fn(() => ({ set: updateSetMock }));
const selectLimitMock = vi.fn();
const selectWhereResult = vi.fn();
const selectMock = vi.fn(() => ({
  from: () => ({
    where: (condition: unknown) => {
      const promise = Promise.resolve(selectWhereResult(condition) ?? []);
      return Object.assign(promise, {
        limit: () => Promise.resolve(selectLimitMock() ?? []),
      });
    },
  }),
}));
const putAttachmentObjectMock = vi.fn();
const batchMock = vi.fn();
const deleteAttachmentObjectMock = vi.fn();

const { getLocaleMock } = vi.hoisted(() => ({ getLocaleMock: vi.fn(async () => "en") }));

vi.mock("next/headers", () => ({
  headers: headersMock,
}));

vi.mock("@/server/i18n", () => ({ getServerLocale: getLocaleMock }));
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
    select: selectMock,
    insert: insertMock,
    delete: deleteMock,
    update: updateMock,
    batch: batchMock,
  },
}));

vi.mock("@/server/logger", () => ({
  logger: {
    error: vi.fn(),
  },
}));

vi.mock("@/server/storage/attachments", () => ({
  putAttachmentObject: putAttachmentObjectMock,
  deleteAttachmentObject: deleteAttachmentObjectMock,
}));

vi.mock("./dispatch", () => ({
  dispatchPendingDueAlerts: vi.fn(),
  dispatchTestNotificationForReminder: vi.fn(),
}));

function editForm(title: string) {
  const formData = new FormData();
  formData.set("id", "rem-1");
  formData.set("title", title);
  formData.set("kind", "deadline");
  formData.set("dueDate", "2027-02-21");
  formData.set("dueTime", "10:00");
  formData.set("alertsJson", JSON.stringify([{ offsetValue: 2, offsetUnit: "days" }]));
  return formData;
}

const keptAlert = {
  id: "alert-kept",
  offsetValue: 2,
  offsetUnit: "days",
  triggerAt: new Date("2027-02-19T10:00:00.000Z"),
};

/** A create form for a reminder with the given alerts. */
function newReminderForm(dueDate: string, dueTime: string, alerts: unknown[]) {
  const formData = new FormData();
  formData.set("title", "Pay rent");
  formData.set("kind", "one_off");
  formData.set("dueDate", dueDate);
  formData.set("dueTime", dueTime);
  formData.set("alertsJson", JSON.stringify(alerts));
  return formData;
}

/** The alert rows of every insert so far. */
function insertedAlerts() {
  return (valuesMock.mock.calls as unknown[][])
    .flatMap(([rows]) => (Array.isArray(rows) ? (rows as Array<{ triggerAt: Date }>) : []))
    .map((row) => row.triggerAt.toISOString());
}

describe("reminders actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    headersMock.mockResolvedValue(new Headers());
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-28T15:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("stores only the alerts that are still ahead", async () => {
    getSessionMock.mockResolvedValue({ user: { id: "user-1" } });
    const { createReminderAction } = await import("./actions");

    const formData = newReminderForm("2026-12-29", "09:00", [
      { offsetValue: 1, offsetUnit: "days" },
      { offsetValue: 0, offsetUnit: "hours" },
    ]);
    formData.set("kind", "deadline");
    const result = await createReminderAction(formData);

    expect(result.ok).toBe(true);
    expect(insertedAlerts()).toEqual(["2026-12-29T09:00:00.000Z"]);
  });

  it("stores the browser's timezone with the language, unless it is unknown", async () => {
    getSessionMock.mockResolvedValue({ user: { id: "user-1" } });
    const { createReminderAction } = await import("./actions");
    const formData = newReminderForm("2027-02-20", "09:00", [
      { offsetValue: 1, offsetUnit: "days" },
    ]);

    formData.set("timeZone", "Europe/Rome");
    await createReminderAction(formData);
    expect(updateSetMock).toHaveBeenLastCalledWith({ locale: "en", timeZone: "Europe/Rome" });

    formData.set("timeZone", "Mars/Olympus");
    expect((await createReminderAction(formData)).ok).toBe(true);
    expect(updateSetMock).toHaveBeenLastCalledWith({ locale: "en", timeZone: undefined });
  });

  it("saves a reminder that is already past without alerts", async () => {
    getSessionMock.mockResolvedValue({ user: { id: "user-1" } });
    const { createReminderAction } = await import("./actions");

    const result = await createReminderAction(
      newReminderForm("2026-12-27", "09:00", [{ offsetValue: 0, offsetUnit: "hours" }]),
    );

    expect(result.ok).toBe(true);
    expect(batchMock.mock.calls[0]?.[0]).toHaveLength(1);
    expect(insertedAlerts()).toEqual([]);
  });

  it("writes nothing when a future reminder would have no alert left", async () => {
    getSessionMock.mockResolvedValue({ user: { id: "user-1" } });
    const { createReminderAction } = await import("./actions");
    const formData = newReminderForm("2026-12-29", "09:00", [
      { offsetValue: 1, offsetUnit: "days" },
    ]);
    formData.set("attachment", new File(["%PDF"], "slip.pdf", { type: "application/pdf" }));

    expect(await createReminderAction(formData)).toEqual({
      ok: false,
      error: expect.stringContaining("already passed"),
    });
    expect(putAttachmentObjectMock).not.toHaveBeenCalled();
    expect(batchMock).not.toHaveBeenCalled();
  });

  it("rejects an edit that would leave a future reminder without an alert", async () => {
    getSessionMock.mockResolvedValue({ user: { id: "user-1" } });
    selectLimitMock.mockReturnValueOnce([{ id: "rem-1" }]);
    selectWhereResult.mockReturnValueOnce([]).mockReturnValueOnce([keptAlert]);
    const { updateReminderAction } = await import("./actions");
    const formData = editForm("Passport");
    // Moved to tomorrow, so the alert two days before has passed.
    formData.set("dueDate", "2026-12-29");

    expect(await updateReminderAction(formData)).toEqual({
      ok: false,
      error: expect.stringContaining("already passed"),
    });
    expect(batchMock).not.toHaveBeenCalled();
  });

  it("allows a title edit after every alert went out", async () => {
    getSessionMock.mockResolvedValue({ user: { id: "user-1" } });
    vi.setSystemTime(new Date("2027-02-20T00:00:00.000Z"));
    selectLimitMock.mockReturnValueOnce([{ id: "rem-1" }]);
    selectWhereResult.mockReturnValueOnce([]).mockReturnValueOnce([keptAlert]);
    const { updateReminderAction } = await import("./actions");

    expect(await updateReminderAction(editForm("Passport (typo fixed)"))).toMatchObject({
      ok: true,
    });
    expect(batchMock.mock.calls[0]?.[0]).toHaveLength(1);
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

  it("creates a reminder with alerts and optional attachment, and rejects malformed alertsJson on update", async () => {
    getSessionMock.mockResolvedValue({ user: { id: "user-1" } });
    const { createReminderAction, updateReminderAction } = await import("./actions");

    const createForm = new FormData();
    createForm.set("title", "Passport renewal");
    createForm.set("kind", "deadline");
    createForm.set("dueDate", "2027-02-20");
    createForm.set("dueTime", "09:00");
    createForm.set("notifyEmail", "true");
    createForm.set("notifyPush", "false");
    createForm.set("alertsJson", JSON.stringify([{ offsetValue: 1, offsetUnit: "months" }]));
    createForm.set(
      "attachment",
      new File([new Uint8Array([37, 80, 68, 70])], "invoice..pdf", { type: "application/pdf" }),
    );

    const created = await createReminderAction(createForm);
    expect(created.ok).toBe(true);
    expect(putAttachmentObjectMock).toHaveBeenCalledTimes(1);
    // Keys come from ids and the MIME type, so a name like "invoice..pdf" cannot break them.
    expect(putAttachmentObjectMock.mock.calls[0]?.[0]).toMatch(/^user-1\/[\w-]+\/[\w-]+\.pdf$/);
    expect(revalidatePathMock).toHaveBeenCalledWith("/reminders");

    const badUpdateForm = new FormData();
    badUpdateForm.set("id", "rem-1");
    badUpdateForm.set("title", "Passport renewal");
    badUpdateForm.set("kind", "deadline");
    badUpdateForm.set("dueDate", "2027-02-20");
    badUpdateForm.set("alertsJson", "{bad");

    expect(await updateReminderAction(badUpdateForm)).toEqual({
      ok: false,
      error: "Invalid alert schedule payload.",
    });

    // The first query checks ownership, the second reads the current alerts.
    selectLimitMock.mockReturnValueOnce([{ id: "rem-1" }]);
    const goodUpdateForm = new FormData();
    goodUpdateForm.set("id", "rem-1");
    goodUpdateForm.set("title", "Updated passport");
    goodUpdateForm.set("kind", "one_off");
    goodUpdateForm.set("dueDate", "2027-02-21");
    goodUpdateForm.set("dueTime", "10:00");
    goodUpdateForm.set("notifyEmail", "true");
    goodUpdateForm.set("notifyPush", "true");
    goodUpdateForm.set("alertsJson", JSON.stringify([{ offsetValue: 2, offsetUnit: "days" }]));

    expect(await updateReminderAction(goodUpdateForm)).toEqual({
      ok: true,
      data: { id: "rem-1" },
    });
  });

  it("keeps every unchanged alert when only the title is edited", async () => {
    getSessionMock.mockResolvedValue({ user: { id: "user-1" } });
    selectLimitMock.mockReturnValueOnce([{ id: "rem-1" }]);
    selectWhereResult.mockReturnValueOnce([]).mockReturnValueOnce([keptAlert]);
    const { updateReminderAction } = await import("./actions");

    expect(await updateReminderAction(editForm("Passport (typo fixed)"))).toMatchObject({
      ok: true,
    });
    expect(batchMock.mock.calls[0]?.[0]).toHaveLength(1);
    expect(deleteMock).not.toHaveBeenCalled();
    expect(insertMock).not.toHaveBeenCalled();
  });

  it("removes only the alerts that are no longer in the schedule", async () => {
    getSessionMock.mockResolvedValue({ user: { id: "user-1" } });
    selectLimitMock.mockReturnValueOnce([{ id: "rem-1" }]);
    selectWhereResult
      .mockReturnValueOnce([])
      .mockReturnValueOnce([keptAlert, { ...keptAlert, id: "alert-old", offsetValue: 5 }]);
    const { updateReminderAction } = await import("./actions");

    await updateReminderAction(editForm("Passport"));

    const condition = new PgDialect().sqlToQuery(
      (deleteWhereMock.mock.calls[0] as unknown[])[0] as SQL,
    );
    expect(condition.params).toEqual(["alert-old"]);
    expect(insertMock).not.toHaveBeenCalled();
  });

  it("writes nothing when the reminder belongs to someone else", async () => {
    getSessionMock.mockResolvedValue({ user: { id: "user-2" } });
    selectLimitMock.mockReturnValueOnce([]);
    const { updateReminderAction } = await import("./actions");

    expect(await updateReminderAction(editForm("Not mine"))).toEqual({
      ok: false,
      error: "Reminder not found.",
    });
    const condition = new PgDialect().sqlToQuery(selectWhereResult.mock.calls[0]?.[0] as SQL);
    expect(condition.params).toEqual(["rem-1", "user-2"]);
    expect(batchMock).not.toHaveBeenCalled();
    expect(insertMock).not.toHaveBeenCalled();
  });

  it("removes the stored file when the reminder batch fails", async () => {
    getSessionMock.mockResolvedValue({ user: { id: "user-1" } });
    batchMock.mockRejectedValueOnce(new Error("database unavailable"));
    const { createReminderAction } = await import("./actions");

    const formData = new FormData();
    formData.set("title", "Passport renewal");
    formData.set("kind", "one_off");
    formData.set("dueDate", "2027-02-20");
    formData.set("alertsJson", JSON.stringify([{ offsetValue: 1, offsetUnit: "days" }]));
    formData.set("attachment", new File(["%PDF"], "slip.pdf", { type: "application/pdf" }));

    expect(await createReminderAction(formData)).toEqual({
      ok: false,
      error: "Could not save reminder.",
    });
    expect(batchMock.mock.calls[0]?.[0]).toHaveLength(3);
    expect(deleteAttachmentObjectMock).toHaveBeenCalledWith(
      putAttachmentObjectMock.mock.calls[0]?.[0],
    );
  });

  it("still reports a deleted reminder when its file cannot be removed", async () => {
    getSessionMock.mockResolvedValue({ user: { id: "user-1" } });
    selectWhereResult.mockReturnValueOnce([{ storageKey: "user-1/rem-1/a.pdf" }]);
    deleteAttachmentObjectMock.mockRejectedValueOnce(new Error("storage unavailable"));
    const { deleteReminderAction } = await import("./actions");

    expect(await deleteReminderAction({ id: "rem-1" })).toEqual({
      ok: true,
      data: { id: "rem-1" },
    });
  });

  it("purges stored attachment objects when deleting a reminder", async () => {
    getSessionMock.mockResolvedValue({ user: { id: "user-1" } });
    selectWhereResult.mockReturnValueOnce([
      { storageKey: "user-1/rem-1/a.pdf" },
      { storageKey: "user-1/rem-1/b.png" },
    ]);
    const { deleteReminderAction } = await import("./actions");

    const result = await deleteReminderAction({ id: "rem-1" });
    expect(result).toEqual({ ok: true, data: { id: "rem-1" } });
    expect(deleteAttachmentObjectMock).toHaveBeenCalledWith("user-1/rem-1/a.pdf");
    expect(deleteAttachmentObjectMock).toHaveBeenCalledWith("user-1/rem-1/b.png");
    expect(deleteMock).toHaveBeenCalledTimes(1);
  });

  it("enforces ownership and MIME validation in uploadAttachmentAction", async () => {
    getSessionMock.mockResolvedValue({ user: { id: "user-1" } });
    const { uploadAttachmentAction } = await import("./actions");

    selectLimitMock.mockReturnValueOnce([]);
    const missingReminder = new FormData();
    missingReminder.set("reminderId", "rem-other");
    missingReminder.set(
      "file",
      new File([new Uint8Array([1, 2])], "bill.pdf", { type: "application/pdf" }),
    );
    expect(await uploadAttachmentAction(missingReminder)).toEqual({
      ok: false,
      error: "Reminder not found.",
    });

    selectLimitMock.mockReturnValueOnce([{ id: "rem-1" }]);
    const badMime = new FormData();
    badMime.set("reminderId", "rem-1");
    badMime.set("file", new File(["<script/>"], "evil.html", { type: "text/html" }));
    const mimeResult = await uploadAttachmentAction(badMime);
    expect(mimeResult.ok).toBe(false);
    expect(putAttachmentObjectMock).not.toHaveBeenCalled();
  });
});
