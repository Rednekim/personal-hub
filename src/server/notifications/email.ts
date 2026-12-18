import { env } from "@/lib/env";
import { logger } from "@/server/logger";

export interface EmailDeliveryInput {
  to: string;
  subject: string;
  text: string;
}

export interface DeliveryOutcome {
  mode: "live" | "preview";
  status: "sent" | "logged" | "failed";
}

/**
 * Sends a transactional reminder email via Resend when RESEND_API_KEY is configured.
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

  const from = env.EMAIL_FROM ?? "PersonalHub <reminders@personalhub.local>";
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: input.subject,
        text: input.text,
      }),
    });

    if (!response.ok) {
      logger.warn("notifications.email_http_error", {
        status: response.status,
      });
      return { mode: "live", status: "failed" };
    }

    return { mode: "live", status: "sent" };
  } catch (error) {
    logger.error("notifications.email_failed", { error });
    return { mode: "live", status: "failed" };
  }
}
