import type { EmailAttachment } from "@/server/notifications/email";
import { renderReminderEmail } from "@/server/notifications/reminder-email-template";

import { buildScheduledAlerts, type ScheduledAlertSpec } from "./lib/alert-schedule";
import {
  ALLOWED_ATTACHMENT_MIMES,
  type CreateReminderInput,
  createReminderInputSchema,
  MAX_ATTACHMENT_BYTES,
} from "./schemas";

export class ReminderValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReminderValidationError";
  }
}

export interface PreparedReminderPlan {
  title: string;
  notes: string;
  kind: "deadline" | "one_off";
  dueAt: Date;
  notifyEmail: boolean;
  notifyPush: boolean;
  alerts: ScheduledAlertSpec[];
}

/** Validates a reminder creation input and computes its scheduled advance alerts. */
export function prepareReminderPlan(rawInput: CreateReminderInput): PreparedReminderPlan {
  const parsed = createReminderInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ReminderValidationError(
      parsed.error.issues[0]?.message ?? "Invalid reminder details.",
    );
  }

  const dueAt = new Date(`${parsed.data.dueDate}T${parsed.data.dueTime}:00.000Z`);
  if (Number.isNaN(dueAt.getTime())) {
    throw new ReminderValidationError("Due date and time are invalid.");
  }

  const alerts = buildScheduledAlerts(dueAt, parsed.data.alerts);
  return {
    title: parsed.data.title,
    notes: parsed.data.notes,
    kind: parsed.data.kind,
    dueAt,
    notifyEmail: parsed.data.notifyEmail,
    notifyPush: parsed.data.notifyPush,
    alerts,
  };
}

/** Validates attachment MIME type and maximum 10 MB size limit. */
export function validateAttachmentMetadata(params: {
  filename: string;
  contentType: string;
  sizeBytes: number;
}): { filename: string; contentType: string; sizeBytes: number } {
  const cleanName = params.filename.trim() || "attachment";
  const allowedSet = new Set<string>(ALLOWED_ATTACHMENT_MIMES);
  if (!allowedSet.has(params.contentType)) {
    throw new ReminderValidationError(
      "Unsupported file type. Upload a JPEG, PNG, WebP image or a PDF document.",
    );
  }
  if (params.sizeBytes <= 0 || params.sizeBytes > MAX_ATTACHMENT_BYTES) {
    throw new ReminderValidationError("Attachment must be between 1 byte and 10 MB.");
  }

  return {
    filename: cleanName.slice(0, 160),
    contentType: params.contentType,
    sizeBytes: params.sizeBytes,
  };
}

export interface DueAlertRecord {
  alertId: string;
  reminderId: string;
  userId: string;
  userEmail: string;
  reminderTitle: string;
  reminderNotes: string;
  dueAt: Date;
  alertLabel: string;
  notifyEmail: boolean;
  notifyPush: boolean;
  pushEndpoints: string[];
  attachments?: EmailAttachment[];
  skippedAttachmentNames?: string[];
}

export interface DispatchDependencies {
  appUrl?: string;
  sendEmail: (input: {
    to: string;
    subject: string;
    text: string;
    html?: string;
    attachments?: EmailAttachment[];
    idempotencyKey?: string;
  }) => Promise<{ mode: "live" | "preview"; status: "sent" | "logged" | "failed" }>;
  sendPush: (
    endpoint: string,
  ) => Promise<{ mode: "live" | "preview"; status: "sent" | "logged" | "failed" }>;
  recordLog: (entry: {
    userId: string;
    reminderId: string;
    alertId: string | null;
    channel: "email" | "push";
    mode: "live" | "preview";
    status: "sent" | "logged" | "failed";
    recipient: string;
    subject: string;
    bodyPreview: string;
  }) => Promise<void>;
  markAlertSent: (alertId: string, sentAt: Date) => Promise<void>;
}

/** Dispatches a batch of due alerts across Email and Web Push and marks each alert sent. */
export async function dispatchDueAlertsBatch(
  alerts: DueAlertRecord[],
  deps: DispatchDependencies,
  now: Date = new Date(),
): Promise<{ processed: number; emailCount: number; pushCount: number }> {
  let processed = 0;
  let emailCount = 0;
  let pushCount = 0;

  for (const item of alerts) {
    const dueIso = item.dueAt.toISOString().slice(0, 10);
    const subject = `Reminder: ${item.reminderTitle} (${item.alertLabel})`;
    const bodyPreview = `${item.reminderTitle} is due on ${dueIso} (${item.alertLabel}).${
      item.reminderNotes ? ` ${item.reminderNotes}` : ""
    }`;

    if (item.notifyEmail) {
      const rendered = renderReminderEmail({
        title: item.reminderTitle,
        dueDate: dueIso,
        alertLabel: item.alertLabel,
        notes: item.reminderNotes,
        appUrl: deps.appUrl,
        attachedFilenames: item.attachments?.map((attachment) => attachment.filename),
        skippedFilenames: item.skippedAttachmentNames,
      });
      const emailOutcome = await deps.sendEmail({
        to: item.userEmail,
        subject,
        text: rendered.text,
        html: rendered.html,
        attachments: item.attachments,
        idempotencyKey: `reminder-alert/${item.alertId}`,
      });
      await deps.recordLog({
        userId: item.userId,
        reminderId: item.reminderId,
        alertId: item.alertId,
        channel: "email",
        mode: emailOutcome.mode,
        status: emailOutcome.status,
        recipient: item.userEmail,
        subject,
        bodyPreview,
      });
      emailCount += 1;
    }

    if (item.notifyPush) {
      const endpoints =
        item.pushEndpoints.length > 0 ? item.pushEndpoints : ["in-app://browser-push-preview"];

      for (const endpoint of endpoints) {
        const isSyntheticPreview = endpoint.startsWith("in-app://");
        const pushOutcome = isSyntheticPreview
          ? { mode: "preview" as const, status: "logged" as const }
          : await deps.sendPush(endpoint);

        await deps.recordLog({
          userId: item.userId,
          reminderId: item.reminderId,
          alertId: item.alertId,
          channel: "push",
          mode: pushOutcome.mode,
          status: pushOutcome.status,
          recipient: isSyntheticPreview ? "Browser push preview" : new URL(endpoint).host,
          subject,
          bodyPreview,
        });
        pushCount += 1;
      }
    }

    await deps.markAlertSent(item.alertId, now);
    processed += 1;
  }

  return { processed, emailCount, pushCount };
}
