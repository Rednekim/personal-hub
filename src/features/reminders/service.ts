import { resolveIntlLocale } from "@/lib/format";
import { DEFAULT_LOCALE, getDictionary, normalizeLocale } from "@/lib/i18n";
import type { ErrorKey } from "@/server/action-utils";
import { logger } from "@/server/logger";
import type { EmailAttachment } from "@/server/notifications/email";
import { renderReminderEmail } from "@/server/notifications/reminder-email-template";

import { type AttachmentMime, isAttachmentMime, MAX_ATTACHMENT_BYTES } from "./constants";
import {
  buildScheduledAlerts,
  formatAlertOffsetLabel,
  type ScheduledAlertSpec,
} from "./lib/alert-schedule";
import { PUSH_PREVIEW_ENDPOINT_PREFIX } from "./lib/push-device";
import {
  type AlertOffsetInput,
  type CreateReminderInput,
  createReminderInputSchema,
} from "./schemas";

/** An alert still failing this long after its first failed attempt is closed. */
const GIVE_UP_AFTER_MS = 24 * 60 * 60 * 1000;

/** Used until the owner has saved a reminder, which records their own timezone. */
const DEFAULT_TIME_ZONE = "Europe/Rome";

/** Rejected reminder input. The action translates `key` for the user. */
export class ReminderValidationError extends Error {
  readonly key: ErrorKey;

  constructor(key: ErrorKey) {
    super(key);
    this.name = "ReminderValidationError";
    this.key = key;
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
    // The only custom schema message is an error key. The rest are Zod's own English.
    const message = parsed.error.issues[0]?.message;
    throw new ReminderValidationError(
      message === "oneOffSingleAlert" ? message : "invalidReminder",
    );
  }

  const dueAt = new Date(`${parsed.data.dueDate}T${parsed.data.dueTime}:00.000Z`);
  if (Number.isNaN(dueAt.getTime())) {
    throw new ReminderValidationError("invalidDueDate");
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

/** Alerts with the same offset and trigger time are the same alert. */
function scheduleKey(alert: { offsetValue: number; offsetUnit: string; triggerAt: Date }): string {
  return `${alert.offsetValue}:${alert.offsetUnit}:${alert.triggerAt.getTime()}`;
}

/**
 * How saving `planned` changes the `current` alerts of a reminder. An unchanged alert is kept, with
 * its sent state. A new alert whose time has already passed is not added, so it is never sent.
 */
export function diffAlertSchedule(
  current: Array<{ id: string; offsetValue: number; offsetUnit: string; triggerAt: Date }>,
  planned: ScheduledAlertSpec[],
  now: Date,
): { removedIds: string[]; added: ScheduledAlertSpec[]; remaining: number } {
  const unmatched = new Map(planned.map((alert) => [scheduleKey(alert), alert]));
  // Each match leaves `unmatched`; a current alert with no match is no longer wanted.
  const removedIds = current
    .filter((alert) => !unmatched.delete(scheduleKey(alert)))
    .map((alert) => alert.id);
  const added = [...unmatched.values()].filter((alert) => alert.triggerAt >= now);

  return { removedIds, added, remaining: current.length - removedIds.length + added.length };
}

/** Validates attachment MIME type and maximum 10 MB size limit. */
export function validateAttachmentMetadata(params: {
  filename: string;
  contentType: string;
  sizeBytes: number;
}): { filename: string; contentType: AttachmentMime; sizeBytes: number } {
  const cleanName = params.filename.trim() || "attachment";
  if (!isAttachmentMime(params.contentType)) {
    throw new ReminderValidationError("attachmentType");
  }
  if (params.sizeBytes <= 0 || params.sizeBytes > MAX_ATTACHMENT_BYTES) {
    throw new ReminderValidationError("attachmentSize");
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
  /** The alert being delivered, or null for a test send. */
  alert: AlertOffsetInput | null;
  /** The owner's timezone and language, null until they save a reminder. */
  timeZone: string | null;
  locale: string | null;
  notifyEmail: boolean;
  notifyPush: boolean;
  pushEndpoints: string[];
  loadAttachments?: () => Promise<LoadedEmailAttachments>;
}

export interface DueAlertRecord extends ReminderDeliveryItem {
  alertId: string;
  alert: AlertOffsetInput;
  /** When an earlier run first failed to deliver it. */
  firstFailedAt?: Date;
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
  ) => Promise<{ mode: "live" | "preview"; status: "sent" | "logged" | "failed" | "gone" }>;
}

export interface DeliveryResult {
  logs: NotificationLogEntry[];
  /** Subscriptions the push service no longer knows. */
  goneEndpoints: string[];
  /** Successful sends only. */
  emailCount: number;
  pushCount: number;
  /** True when no enabled channel needs another attempt. */
  complete: boolean;
}

export interface DispatchDependencies extends DeliveryDependencies {
  /** Writes the log rows and, when sentAt is set, closes the alert, in one transaction. */
  saveOutcome: (
    alertId: string,
    logs: NotificationLogEntry[],
    sentAt: Date | null,
  ) => Promise<void>;
}

export interface DispatchSummary {
  processed: number;
  failed: number;
  emailCount: number;
  pushCount: number;
}

/** Endpoints that reach a real browser, unlike the in-app preview placeholders. */
export function deviceEndpoints(endpoints: string[]): string[] {
  return endpoints.filter((endpoint) => !endpoint.startsWith(PUSH_PREVIEW_ENDPOINT_PREFIX));
}

/** Language, alert label and undated subject. Formats no date, so the failure log can use it. */
function describeAlert(item: ReminderDeliveryItem) {
  const locale = normalizeLocale(item.locale) ?? DEFAULT_LOCALE;
  const copy = getDictionary(locale).reminderEmail;
  const label = item.alert
    ? formatAlertOffsetLabel(item.alert.offsetValue, item.alert.offsetUnit, locale)
    : copy.testAlert;
  const subject = item.alert
    ? `${copy.reminder}: ${item.reminderTitle} (${label})`
    : `${copy.testAlert}: ${item.reminderTitle}`;
  return { locale, copy, label, subject };
}

/** Delivers one notification (scheduled or test) across its enabled channels. Saves nothing. */
export async function deliverReminderNotification(
  item: ReminderDeliveryItem,
  deps: DeliveryDependencies,
): Promise<DeliveryResult> {
  const { locale, copy, label } = describeAlert(item);
  const due = new Intl.DateTimeFormat(resolveIntlLocale(locale), {
    timeZone: item.timeZone ?? DEFAULT_TIME_ZONE,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(item.dueAt);
  const subject = item.alert
    ? `${copy.reminder}: ${item.reminderTitle} · ${due} (${label})`
    : `${copy.testAlert}: ${item.reminderTitle} · ${due}`;
  const summary = item.alert
    ? `${item.reminderTitle} · ${copy.dueDate}: ${due} (${label})`
    : `${copy.testAlert}: ${item.reminderTitle} · ${copy.dueDate}: ${due}`;
  const bodyPreview = [summary, item.reminderNotes].filter(Boolean).join(" · ");
  const logBase = {
    userId: item.userId,
    reminderId: item.reminderId,
    alertId: item.alertId,
    subject,
    bodyPreview,
  };
  const result: DeliveryResult = {
    logs: [],
    goneEndpoints: [],
    emailCount: 0,
    pushCount: 0,
    complete: true,
  };

  if (item.notifyEmail) {
    const loaded = await item.loadAttachments?.();
    const rendered = renderReminderEmail({
      title: item.reminderTitle,
      dueDate: due,
      alertLabel: label,
      locale,
      notes: item.reminderNotes,
      appUrl: deps.appUrl,
      isTest: item.alert === null,
      attachedFilenames: loaded?.attachments.map((attachment) => attachment.filename),
      skippedFilenames: loaded?.skippedFilenames,
    });

    const outcome = await deps.sendEmail({
      to: item.userEmail,
      subject,
      text: rendered.text,
      html: rendered.html,
      attachments: loaded?.attachments,
      ...(item.alertId ? { idempotencyKey: `reminder-alert/${item.alertId}` } : {}),
    });

    result.logs.push({
      ...logBase,
      channel: "email",
      mode: outcome.mode,
      status: outcome.status,
      recipient: item.userEmail,
    });
    if (outcome.status === "failed") {
      result.complete = false;
    } else {
      result.emailCount = 1;
    }
  }

  if (item.notifyPush) {
    // Preview placeholders never accept a push, so they only count when there is no real device.
    const devices = deviceEndpoints(item.pushEndpoints);
    const placeholders =
      item.pushEndpoints.length > 0 ? item.pushEndpoints : ["in-app://browser-push-preview"];
    const targets = devices.length > 0 ? devices : placeholders;

    const outcomes = await Promise.all(
      targets.map(async (endpoint) => {
        if (devices.length === 0) {
          return { endpoint, mode: "preview" as const, status: "logged" as const };
        }
        try {
          return { endpoint, ...(await deps.sendPush(endpoint)) };
        } catch {
          return { endpoint, mode: "live" as const, status: "failed" as const };
        }
      }),
    );

    for (const { endpoint, mode, status } of outcomes) {
      let recipient = "Browser push preview";
      if (!endpoint.startsWith("in-app://")) {
        try {
          recipient = new URL(endpoint).host;
        } catch {
          recipient = "Unknown push host";
        }
      }
      if (status === "gone") {
        result.goneEndpoints.push(endpoint);
      } else if (status !== "failed") {
        result.pushCount += 1;
      }
      result.logs.push({
        ...logBase,
        channel: "push",
        mode,
        status: status === "gone" ? "failed" : status,
        recipient,
      });
    }

    // Done once one device accepted it, or when every device turned out to be gone.
    if (result.pushCount === 0 && result.goneEndpoints.length < outcomes.length) {
      result.complete = false;
    }
  }

  return result;
}

/** Log row for an alert whose delivery threw, so the next runs hold it back for a while. */
function failedAttemptLog(item: DueAlertRecord): NotificationLogEntry {
  const { copy, subject } = describeAlert(item);
  return {
    userId: item.userId,
    reminderId: item.reminderId,
    alertId: item.alertId,
    channel: item.notifyEmail ? "email" : "push",
    mode: "live",
    status: "failed",
    recipient: item.notifyEmail ? item.userEmail : "Unknown push host",
    subject,
    bodyPreview: copy.deliveryError,
  };
}

/**
 * Delivers due alerts with bounded concurrency. One failing alert never stops the others.
 * An alert is closed when every channel is done, or after 24 hours of failed attempts.
 */
export async function dispatchDueAlertsBatch(
  alerts: DueAlertRecord[],
  deps: DispatchDependencies,
  now: Date,
  concurrency: number,
): Promise<DispatchSummary & { goneEndpoints: string[] }> {
  const summary = { processed: 0, failed: 0, emailCount: 0, pushCount: 0 };
  const goneEndpoints = new Set<string>();
  const gaveUpAlertIds: string[] = [];
  const queue = alerts.values();

  async function dispatchOne(item: DueAlertRecord): Promise<void> {
    let result: DeliveryResult;
    try {
      result = await deliverReminderNotification(item, deps);
    } catch (error) {
      logger.error("reminders.alert_failed", { error, alertId: item.alertId });
      result = {
        logs: [failedAttemptLog(item)],
        goneEndpoints: [],
        emailCount: 0,
        pushCount: 0,
        complete: false,
      };
    }

    for (const endpoint of result.goneEndpoints) {
      goneEndpoints.add(endpoint);
    }
    summary.emailCount += result.emailCount;
    summary.pushCount += result.pushCount;
    summary[result.complete ? "processed" : "failed"] += 1;

    const gaveUp =
      !result.complete &&
      item.firstFailedAt !== undefined &&
      now.getTime() - item.firstFailedAt.getTime() > GIVE_UP_AFTER_MS;
    if (gaveUp) {
      gaveUpAlertIds.push(item.alertId);
    }

    try {
      await deps.saveOutcome(item.alertId, result.logs, result.complete || gaveUp ? now : null);
    } catch (error) {
      // The next run tries again; the email idempotency key prevents a second email.
      logger.error("reminders.alert_save_failed", { error, alertId: item.alertId });
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, alerts.length) }, async () => {
      for (const item of queue) {
        await dispatchOne(item);
      }
    }),
  );

  // One report per run: each one is an outgoing request that the run's budget does not count.
  if (gaveUpAlertIds.length > 0) {
    logger.error("reminders.alert_gave_up", {
      error: new Error("Reminder alerts were not delivered after 24 hours of retries."),
      alertIds: gaveUpAlertIds,
    });
  }

  return { ...summary, goneEndpoints: [...goneEndpoints] };
}
