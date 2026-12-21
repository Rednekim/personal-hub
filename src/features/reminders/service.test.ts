import { describe, expect, it } from "vitest";

import { computeAlertTriggerAt } from "./lib/alert-schedule";
import {
  buildSampleDocumentCardPngBytes,
  buildSamplePaymentSlipPdfBytes,
} from "./lib/sample-reminders";
import {
  dispatchDueAlertsBatch,
  prepareReminderPlan,
  ReminderValidationError,
  validateAttachmentMetadata,
} from "./service";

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

  it("dispatches due alerts to email and push preview logs and marks alerts sent", async () => {
    const logs: Array<{ channel: string; mode: string; status: string }> = [];
    const sentAlertIds: string[] = [];
    const sentEmails: Array<{
      html?: string;
      attachmentNames: string[];
      idempotencyKey?: string;
    }> = [];
    const pdfBytes = buildSamplePaymentSlipPdfBytes();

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
          alertLabel: "2 days before",
          notifyEmail: true,
          notifyPush: true,
          pushEndpoints: [],
          attachments: [
            {
              filename: "slip.pdf",
              content: pdfBytes,
              contentType: "application/pdf",
            },
          ],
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
        recordLog: async (entry) => {
          logs.push({ channel: entry.channel, mode: entry.mode, status: entry.status });
        },
        markAlertSent: async (alertId) => {
          sentAlertIds.push(alertId);
        },
      },
    );

    expect(result).toEqual({ processed: 1, emailCount: 1, pushCount: 1 });
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0]?.idempotencyKey).toBe("reminder-alert/alert-1");
    expect(sentEmails[0]?.attachmentNames).toEqual(["slip.pdf"]);
    expect(sentEmails[0]?.html).toContain("https://hub.example.ch/icons/icon-192.png");
    expect(sentEmails[0]?.html).toContain("Electricity bill");
    expect(logs).toEqual([
      { channel: "email", mode: "preview", status: "logged" },
      { channel: "push", mode: "preview", status: "logged" },
    ]);
    expect(sentAlertIds).toEqual(["alert-1"]);
  });

  it("builds valid sample PDF and PNG attachment binaries", () => {
    const pdf = buildSamplePaymentSlipPdfBytes();
    const png = buildSampleDocumentCardPngBytes();
    expect(new TextDecoder().decode(pdf.subarray(0, 8))).toBe("%PDF-1.4");
    expect(Array.from(png.subarray(0, 4))).toEqual([137, 80, 78, 71]);
  });
});
