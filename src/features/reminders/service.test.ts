import { describe, expect, it, vi } from "vitest";

import { computeAlertTriggerAt } from "./lib/alert-schedule";
import {
  deliverReminderNotification,
  dispatchDueAlertsBatch,
  prepareReminderPlan,
  ReminderValidationError,
  validateAttachmentMetadata,
} from "./service";

/** A reminder whose single alert has offset zero in the given unit. */
function planAtOffsetZero(offsetUnit: "hours" | "days") {
  return prepareReminderPlan({
    title: "Pay rent",
    notes: "",
    kind: "one_off",
    dueDate: "2027-01-10",
    dueTime: "09:00",
    alerts: [{ offsetValue: 0, offsetUnit }],
    notifyEmail: true,
    notifyPush: false,
  });
}

/** The email for a rent reminder due at 23:30 UTC. */
async function sendRentEmail(preferences: { timeZone: string | null; locale: string | null }) {
  const emails: Array<{ subject: string; text: string; html?: string }> = [];
  await deliverReminderNotification(
    {
      alertId: "alert-1",
      reminderId: "rem-1",
      userId: "user-1",
      userEmail: "user@example.ch",
      reminderTitle: "Pay rent",
      reminderNotes: "",
      dueAt: new Date("2027-01-10T23:30:00.000Z"),
      alert: { offsetValue: 0, offsetUnit: "hours" },
      notifyEmail: true,
      notifyPush: false,
      pushEndpoints: [],
      ...preferences,
    },
    {
      sendEmail: async (email) => {
        emails.push(email);
        return { mode: "preview", status: "logged" };
      },
      sendPush: async () => ({ mode: "preview", status: "logged" }),
    },
  );
  return emails[0];
}

describe("reminders domain service", () => {
  it("computes multi-stage deadline alerts including 2027-02-20 passport schedule and month-end clamping", () => {
    const plan = prepareReminderPlan({
      title: "Passport renewal",
      notes: "Renew before travel",
      kind: "deadline",
      dueDate: "2027-02-20",
      dueTime: "09:00",
      alerts: [
        { offsetValue: 2, offsetUnit: "months" },
        { offsetValue: 1, offsetUnit: "months" },
        { offsetValue: 2, offsetUnit: "weeks" },
      ],
      notifyEmail: true,
      notifyPush: true,
    });

    expect(plan.alerts.map((a) => a.triggerAt.toISOString().slice(0, 10))).toEqual([
      "2026-12-20",
      "2027-01-20",
      "2027-02-06",
    ]);
    expect(plan.alerts.map((a) => a.label)).toEqual([
      "2 mesi prima",
      "1 mese prima",
      "2 settimane prima",
    ]);

    const clamped = computeAlertTriggerAt(new Date("2027-03-31T09:00:00.000Z"), 1, "months");
    expect(clamped.toISOString().slice(0, 10)).toBe("2027-02-28");
  });

  it("accepts an offset of zero only in hours", () => {
    expect(planAtOffsetZero("hours").alerts).toHaveLength(1);
    expect(() => planAtOffsetZero("days")).toThrow(ReminderValidationError);
  });

  it("enforces single alert for one-off reminders and validates image/PDF attachments", () => {
    expect(() =>
      prepareReminderPlan({
        title: "Electricity bill",
        notes: "",
        kind: "one_off",
        dueDate: "2026-12-22",
        dueTime: "09:00",
        alerts: [
          { offsetValue: 2, offsetUnit: "days" },
          { offsetValue: 1, offsetUnit: "days" },
        ],
        notifyEmail: true,
        notifyPush: false,
      }),
    ).toThrow(ReminderValidationError);

    expect(() =>
      validateAttachmentMetadata({
        filename: "script.sh",
        contentType: "text/x-shellscript",
        sizeBytes: 120,
      }),
    ).toThrow(ReminderValidationError);

    expect(
      validateAttachmentMetadata({
        filename: "slip.pdf",
        contentType: "application/pdf",
        sizeBytes: 2048,
      }).contentType,
    ).toBe("application/pdf");
  });

  it("names the translated message for each rejected input", () => {
    const valid = {
      title: "Electricity bill",
      notes: "",
      kind: "deadline" as const,
      dueDate: "2026-12-22",
      dueTime: "09:00",
      alerts: [{ offsetValue: 1, offsetUnit: "days" as const }],
      notifyEmail: true,
      notifyPush: false,
    };
    const pdf = { filename: "slip.pdf", contentType: "application/pdf", sizeBytes: 2048 };

    expect(() => prepareReminderPlan({ ...valid, title: "x" })).toThrow(
      expect.objectContaining({ key: "invalidReminder" }),
    );
    expect(() => prepareReminderPlan({ ...valid, dueDate: "2026-99-99" })).toThrow(
      expect.objectContaining({ key: "invalidDueDate" }),
    );
    expect(() =>
      prepareReminderPlan({
        ...valid,
        kind: "one_off",
        alerts: [...valid.alerts, ...valid.alerts],
      }),
    ).toThrow(expect.objectContaining({ key: "oneOffSingleAlert" }));
    expect(() => validateAttachmentMetadata({ ...pdf, contentType: "text/plain" })).toThrow(
      expect.objectContaining({ key: "attachmentType" }),
    );
    expect(() => validateAttachmentMetadata({ ...pdf, sizeBytes: 0 })).toThrow(
      expect.objectContaining({ key: "attachmentSize" }),
    );
  });

  it("keeps going when alerts throw and closes only the delivered one", async () => {
    const closed: string[] = [];
    const alerts = [1, 2, 3, 4, 5, 6].map((n) => ({
      alertId: `alert-${n}`,
      reminderId: `rem-${n}`,
      userId: "user-1",
      userEmail: "user@example.ch",
      reminderTitle: `Bill ${n}`,
      reminderNotes: "",
      dueAt: new Date("2026-12-22T09:00:00.000Z"),
      alert: { offsetValue: 1, offsetUnit: "days" as const },
      timeZone: null,
      locale: "en",
      notifyEmail: true,
      notifyPush: false,
      pushEndpoints: [],
    }));

    const result = await dispatchDueAlertsBatch(
      alerts,
      {
        sendEmail: async ({ idempotencyKey }) => {
          if (idempotencyKey !== "reminder-alert/alert-6") {
            throw new Error("boom");
          }
          return { mode: "live", status: "sent" };
        },
        sendPush: vi.fn(),
        saveOutcome: async (alertId, _logs, sentAt) => {
          if (sentAt) {
            closed.push(alertId);
          }
        },
      },
      new Date("2026-12-21T09:15:00.000Z"),
      2,
    );

    expect(result).toMatchObject({ processed: 1, failed: 5 });
    expect(closed).toEqual(["alert-6"]);
  });

  it("dispatches due alerts to email and push preview logs and marks alerts sent", async () => {
    const saved: Array<{ alertId: string; channels: string[]; closed: boolean }> = [];
    const sentEmails: Array<{
      html?: string;
      attachmentNames: string[];
      idempotencyKey?: string;
    }> = [];
    const pdfBytes = new TextEncoder().encode("%PDF-1.4\n%%EOF\n");

    const result = await dispatchDueAlertsBatch(
      [
        {
          alertId: "alert-1",
          reminderId: "rem-1",
          userId: "user-1",
          userEmail: "user@example.ch",
          reminderTitle: "Electricity bill",
          reminderNotes: "CHF 112.00",
          dueAt: new Date("2026-12-22T09:00:00.000Z"),
          alert: { offsetValue: 2, offsetUnit: "days" as const },
          timeZone: null,
          locale: "en",
          notifyEmail: true,
          notifyPush: true,
          pushEndpoints: [],
          loadAttachments: async () => ({
            attachments: [
              { filename: "slip.pdf", content: pdfBytes, contentType: "application/pdf" },
            ],
            skippedFilenames: [],
          }),
        },
      ],
      {
        appUrl: "https://hub.example.ch",
        sendEmail: async (input) => {
          sentEmails.push({
            html: input.html,
            attachmentNames: input.attachments?.map((a) => a.filename) ?? [],
            idempotencyKey: input.idempotencyKey,
          });
          return { mode: "preview", status: "logged" };
        },
        sendPush: async () => ({ mode: "preview", status: "logged" }),
        saveOutcome: async (alertId, logs, sentAt) => {
          saved.push({
            alertId,
            channels: logs.map((entry) => `${entry.channel}:${entry.status}`),
            closed: sentAt !== null,
          });
        },
      },
      new Date("2026-12-20T09:00:00.000Z"),
      1,
    );

    expect(result).toEqual({
      processed: 1,
      failed: 0,
      emailCount: 1,
      pushCount: 1,
      goneEndpoints: [],
    });
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0]?.idempotencyKey).toBe("reminder-alert/alert-1");
    expect(sentEmails[0]?.attachmentNames).toEqual(["slip.pdf"]);
    expect(sentEmails[0]?.html).toContain("https://hub.example.ch/icons/icon-192.png");
    expect(sentEmails[0]?.html).toContain("Electricity bill");
    expect(saved).toEqual([
      { alertId: "alert-1", channels: ["email:logged", "push:logged"], closed: true },
    ]);
  });

  it("writes one language, in the owner's local time, with Rome and Italian as the fallback", async () => {
    const italian = await sendRentEmail({ timeZone: null, locale: null });
    expect(italian?.subject).toBe(
      "Promemoria: Pay rent · 11 gen 2027, 00:30 (All'ora di scadenza)",
    );
    expect(italian?.text).toContain("Scadenza: 11 gen 2027, 00:30");
    expect(italian?.html).toContain('<html lang="it">');
    expect(italian?.html).not.toMatch(/Due date|Sent by/);

    const english = await sendRentEmail({ timeZone: "America/New_York", locale: "en" });
    expect(english?.subject).toBe("Reminder: Pay rent · 10 Jan 2027, 18:30 (At due time)");
    expect(english?.text).toContain("Due date: 10 Jan 2027, 18:30");
    expect(english?.html).toContain('<html lang="en">');
  });
});
