import type { EmailAttachment } from "@/server/notifications/email";
import { renderReminderEmail } from "@/server/notifications/reminder-email-template";

import { ALLOWED_ATTACHMENT_MIMES, MAX_ATTACHMENT_BYTES } from "./constants";
import { buildScheduledAlerts, type ScheduledAlertSpec } from "./lib/alert-schedule";
import { type CreateReminderInput, createReminderInputSchema } from "./schemas";

const DEFAULT_DISPATCH_CONCURRENCY = 5;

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

export interface NotificationLogEntry {
  userId: string;
  reminderId: string;
  alertId: string | null;
  channel: "email" | "push";
  mode: "live" | "preview";
  status: "sent" | "logged" | "failed";
  recipient: string;
  subject: string;
  bodyPreview: string;
}

export interface LoadedEmailAttachments {
  attachments: EmailAttachment[];
  skippedFilenames: string[];
}

export interface ReminderDeliveryItem {
  alertId: string | null;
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
  isTest?: boolean;
  attachments?: EmailAttachment[];
  skippedAttachmentNames?: string[];
  loadAttachments?: () => Promise<LoadedEmailAttachments>;
}

export interface DueAlertRecord extends ReminderDeliveryItem {
  alertId: string;
}

export interface DeliveryDependencies {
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
  recordLogs?: (entries: NotificationLogEntry[]) => Promise<void>;
  recordLog?: (entry: NotificationLogEntry) => Promise<void>;
}

export interface DispatchDependencies extends DeliveryDependencies {
  markAlertSent: (alertId: string, sentAt: Date) => Promise<void>;
}

/** Delivers a single reminder notification (scheduled or test) across enabled email and push channels. */
export async function deliverReminderNotification(
  item: ReminderDeliveryItem,
  deps: DeliveryDependencies,
): Promise<{ emailCount: number; pushCount: number }> {
  const dueIso = item.dueAt.toISOString().slice(0, 10);
  const subject = item.isTest
    ? `Test alert: ${item.reminderTitle}`
    : `Reminder: ${item.reminderTitle} (${item.alertLabel})`;
  const bodyPreview = item.isTest
    ? `Test delivery for "${item.reminderTitle}" due ${dueIso}.${
        item.reminderNotes ? ` ${item.reminderNotes}` : ""
      }`
    : `${item.reminderTitle} is due on ${dueIso} (${item.alertLabel}).${
        item.reminderNotes ? ` ${item.reminderNotes}` : ""
      }`;

  const logEntries: NotificationLogEntry[] = [];
  let emailCount = 0;
  let pushCount = 0;

  if (item.notifyEmail) {
    const loaded = item.loadAttachments
      ? await item.loadAttachments()
      : {
          attachments: item.attachments,
          skippedFilenames: item.skippedAttachmentNames,
        };

    const rendered = renderReminderEmail({
      title: item.reminderTitle,
      dueDate: dueIso,
      alertLabel: item.isTest ? "Test alert" : item.alertLabel,
      notes: item.reminderNotes,
      appUrl: deps.appUrl,
      isTest: item.isTest,
      attachedFilenames: loaded.attachments?.map((attachment) => attachment.filename),
      skippedFilenames: loaded.skippedFilenames,
    });

    const emailOutcome = await deps.sendEmail({
      to: item.userEmail,
      subject,
      text: rendered.text,
      html: rendered.html,
      attachments: loaded.attachments,
      ...(item.alertId ? { idempotencyKey: `reminder-alert/${item.alertId}` } : {}),
    });

    logEntries.push({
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

    const pushResults = await Promise.allSettled(
      endpoints.map(async (endpoint) => {
        const isSyntheticPreview = endpoint.startsWith("in-app://");
        const pushOutcome = isSyntheticPreview
          ? { mode: "preview" as const, status: "logged" as const }
          : await deps.sendPush(endpoint);
        return pushOutcome;
      }),
    );

    for (const [index, endpoint] of endpoints.entries()) {
      const result = pushResults[index];
      const isSyntheticPreview = endpoint.startsWith("in-app://");
      const pushOutcome =
        result?.status === "fulfilled"
          ? result.value
          : { mode: "live" as const, status: "failed" as const };

      let recipient = "Browser push preview";
      if (!isSyntheticPreview) {
        try {
          recipient = new URL(endpoint).host;
        } catch {
          recipient = "Unknown push host";
        }
      }

      logEntries.push({
        userId: item.userId,
        reminderId: item.reminderId,
        alertId: item.alertId,
        channel: "push",
        mode: pushOutcome.mode,
        status: pushOutcome.status,
        recipient,
        subject,
        bodyPreview,
      });
      pushCount += 1;
    }
  }

  if (logEntries.length > 0) {
    if (deps.recordLogs) {
      await deps.recordLogs(logEntries);
    } else if (deps.recordLog) {
      for (const entry of logEntries) {
        await deps.recordLog(entry);
      }
    }
  }

  return { emailCount, pushCount };
}

/** Dispatches a batch of due alerts with bounded concurrency and marks each alert sent immediately. */
export async function dispatchDueAlertsBatch(
  alerts: DueAlertRecord[],
  deps: DispatchDependencies,
  now: Date = new Date(),
  concurrency: number = DEFAULT_DISPATCH_CONCURRENCY,
): Promise<{ processed: number; emailCount: number; pushCount: number }> {
  if (alerts.length === 0) {
    return { processed: 0, emailCount: 0, pushCount: 0 };
  }

  let processed = 0;
  let emailCount = 0;
  let pushCount = 0;
  let cursor = 0;

  const workerCount = Math.max(1, Math.min(concurrency, alerts.length));
  const workerResults = await Promise.allSettled(
    Array.from({ length: workerCount }, async () => {
      while (cursor < alerts.length) {
        const idx = cursor;
        cursor += 1;
        const item = alerts[idx];
        if (!item) {
          break;
        }
        const outcome = await deliverReminderNotification(item, deps);
        await deps.markAlertSent(item.alertId, now);
        processed += 1;
        emailCount += outcome.emailCount;
        pushCount += outcome.pushCount;
      }
    }),
  );

  const firstFailure = workerResults.find(
    (result): result is PromiseRejectedResult => result.status === "rejected",
  );
  if (firstFailure) {
    throw firstFailure.reason;
  }

  return { processed, emailCount, pushCount };
}
