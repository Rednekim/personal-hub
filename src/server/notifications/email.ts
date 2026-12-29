import { Resend } from "resend";

import { env } from "@/lib/env";
import { logger } from "@/server/logger";

export const DEFAULT_EMAIL_FROM = "PersonalHub <onboarding@resend.dev>";

export interface EmailAttachment {
  filename: string;
  content: Uint8Array;
  contentType: string;
}

export interface EmailDeliveryInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
  attachments?: EmailAttachment[];
  idempotencyKey?: string;
}

export interface DeliveryOutcome {
  mode: "live" | "preview";
  status: "sent" | "logged" | "failed";
}

let cachedResendApiKey: string | null = null;
let cachedResendClient: Resend | null = null;

function getResendClient(apiKey: string): Resend {
  if (cachedResendClient && cachedResendApiKey === apiKey) {
    return cachedResendClient;
  }
  cachedResendApiKey = apiKey;
  cachedResendClient = new Resend(apiKey);
  return cachedResendClient;
}

/**
 * Sends a transactional reminder email via the official Resend SDK when RESEND_API_KEY is set.
 * Falls back to structured console logging + in-app preview mode when unset.
 */
export async function sendReminderEmail(input: EmailDeliveryInput): Promise<DeliveryOutcome> {
  const apiKey = env.RESEND_API_KEY;
  if (!apiKey) {
    logger.info("notifications.email_preview", {
      to: input.to,
      subject: input.subject,
    });
    return { mode: "preview", status: "logged" };
  }

  const from = env.EMAIL_FROM ?? DEFAULT_EMAIL_FROM;
  const resend = getResendClient(apiKey);

  try {
    const payload = {
      from,
      to: [input.to],
      subject: input.subject,
      text: input.text,
      ...(input.html ? { html: input.html } : {}),
      ...(input.attachments && input.attachments.length > 0
        ? {
            attachments: input.attachments.map((attachment) => ({
              filename: attachment.filename,
              content: attachment.content,
              contentType: attachment.contentType,
            })),
          }
        : {}),
    };

    const { data, error } = await resend.emails.send(
      payload,
      input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : undefined,
    );

    // The key was already accepted with other content, so this email has gone out before.
    if (error?.name === "invalid_idempotent_request") {
      logger.info("notifications.email_already_sent");
      return { mode: "live", status: "sent" };
    }

    if (error) {
      logger.warn("notifications.email_error", {
        name: error.name,
        message: error.message,
        statusCode: error.statusCode,
      });
      return { mode: "live", status: "failed" };
    }

    logger.info("notifications.email_sent", {
      id: data?.id,
    });
    return { mode: "live", status: "sent" };
  } catch (error) {
    logger.error("notifications.email_failed", { error });
    return { mode: "live", status: "failed" };
  }
}
