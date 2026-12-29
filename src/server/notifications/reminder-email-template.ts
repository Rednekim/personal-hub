import { type AppLocale, getDictionary } from "@/lib/i18n";

export interface ReminderEmailTemplateInput {
  locale: AppLocale;
  title: string;
  dueDate: string;
  alertLabel: string;
  notes?: string;
  appUrl?: string;
  isTest?: boolean;
  attachedFilenames?: string[];
  skippedFilenames?: string[];
}

export interface RenderedReminderEmail {
  html: string;
  text: string;
}

const FONT_STACK =
  "'DM Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const DISPLAY_FONT_STACK =
  "'Space Grotesk', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeHttpOrigin(appUrl?: string): string | null {
  if (!appUrl) {
    return null;
  }
  try {
    const parsed = new URL(appUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Renders the branded HTML and plain-text reminder alert email using PersonalHub's
 * Warm Ivory / Ink Black / Rush Red design tokens.
 */
export function renderReminderEmail(input: ReminderEmailTemplateInput): RenderedReminderEmail {
  const copy = getDictionary(input.locale).reminderEmail;
  const origin = normalizeHttpOrigin(input.appUrl);
  const logoUrl = origin ? `${origin}/icons/icon-192.png` : null;
  const remindersUrl = origin ? `${origin}/reminders` : null;
  const attached = input.attachedFilenames ?? [];
  const skipped = input.skippedFilenames ?? [];
  const trimmedNotes = input.notes?.trim() ?? "";

  const safeTitle = escapeHtml(input.title);
  const safeDueDate = escapeHtml(input.dueDate);
  const safeAlertLabel = escapeHtml(input.alertLabel);
  const safeNotesHtml = trimmedNotes ? escapeHtml(trimmedNotes).replace(/\r?\n/g, "<br />") : "";

  const preheader = escapeHtml(
    `${input.title} · ${copy.dueDate}: ${input.dueDate} (${input.alertLabel})`,
  );

  const logoCell = logoUrl
    ? `<td style="width:40px;padding-right:12px;vertical-align:middle;">
        <img src="${escapeHtml(logoUrl)}" width="32" height="32" alt="PersonalHub" style="display:block;width:32px;height:32px;border-radius:6px;border:0;" />
      </td>`
    : `<td style="width:20px;padding-right:10px;vertical-align:middle;">
        <span style="display:inline-block;width:12px;height:12px;background-color:#E52620;border-radius:2px;">&nbsp;</span>
      </td>`;

  const notesBlock = safeNotesHtml
    ? `<tr>
        <td style="padding:16px 0 0 0;">
          <div style="background-color:#F2EBDD;border:1px solid #D5CBB8;border-radius:6px;padding:14px 16px;font-family:${FONT_STACK};font-size:15px;line-height:1.5;color:#20201E;">
            <div style="font-size:13px;font-weight:600;color:#5C5952;margin-bottom:6px;">${escapeHtml(copy.notes)}</div>
            <div>${safeNotesHtml}</div>
          </div>
        </td>
      </tr>`
    : "";

  const attachmentItemsHtml = [
    attached.length > 0
      ? `<div style="margin-bottom:${skipped.length > 0 ? "8px" : "0"};">
          <strong style="color:#20201E;">${escapeHtml(copy.attached)} (${attached.length}):</strong>
          <span style="color:#5C5952;"> ${attached.map(escapeHtml).join(", ")}</span>
        </div>`
      : "",
    skipped.length > 0
      ? `<div>
          <strong style="color:#20201E;">${escapeHtml(copy.viewInApp)}:</strong>
          <span style="color:#5C5952;"> ${skipped.map(escapeHtml).join(", ")}</span>
        </div>`
      : "",
  ]
    .filter(Boolean)
    .join("");

  const attachmentsBlock = attachmentItemsHtml
    ? `<tr>
        <td style="padding:16px 0 0 0;">
          <div style="background-color:#E7DEC9;border:1px solid #D5CBB8;border-radius:6px;padding:12px 16px;font-family:${FONT_STACK};font-size:13px;line-height:1.5;">
            ${attachmentItemsHtml}
          </div>
        </td>
      </tr>`
    : "";

  const ctaBlock = remindersUrl
    ? `<tr>
        <td style="padding:24px 0 0 0;">
          <a href="${escapeHtml(remindersUrl)}" style="display:inline-block;background-color:#20201E;color:#F2EBDD;font-family:${FONT_STACK};font-size:15px;font-weight:600;text-decoration:none;padding:12px 20px;border-radius:6px;">
            ${escapeHtml(copy.openReminders)}
          </a>
        </td>
      </tr>`
    : "";

  const testBanner = input.isTest
    ? `<span style="display:inline-block;margin-left:8px;padding:2px 8px;background-color:#E7DEC9;border:1px solid #D5CBB8;border-radius:4px;font-size:12px;font-weight:600;color:#20201E;">${escapeHtml(copy.testBadge)}</span>`
    : "";

  const html = `<!doctype html>
<html lang="${input.locale}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${safeTitle}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#F2EBDD;color:#20201E;font-family:${FONT_STACK};-webkit-font-smoothing:antialiased;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${preheader}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F2EBDD;width:100%;">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;width:100%;">
            <tr>
              <td style="padding:0 0 16px 0;">
                <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    ${logoCell}
                    <td style="vertical-align:middle;font-family:${DISPLAY_FONT_STACK};font-size:18px;font-weight:700;letter-spacing:-0.02em;color:#20201E;">
                      PersonalHub
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="background-color:#F8F3E9;border:1px solid #D5CBB8;border-top:3px solid #E52620;border-radius:8px;padding:28px 24px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td style="font-family:${FONT_STACK};font-size:13px;font-weight:600;color:#5C5952;padding:0 0 8px 0;">
                      <span style="display:inline-block;width:8px;height:8px;background-color:#E52620;border-radius:50%;margin-right:8px;vertical-align:middle;"></span>
                      <span style="vertical-align:middle;">${safeAlertLabel}</span>${testBanner}
                    </td>
                  </tr>
                  <tr>
                    <td style="font-family:${DISPLAY_FONT_STACK};font-size:22px;line-height:1.25;font-weight:700;letter-spacing:-0.02em;color:#20201E;padding:0 0 16px 0;">
                      ${safeTitle}
                    </td>
                  </tr>
                  <tr>
                    <td style="border-top:1px solid #D5CBB8;padding:16px 0 0 0;">
                      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                        <tr>
                          <td style="font-family:${FONT_STACK};font-size:13px;color:#5C5952;width:96px;padding:0 8px 0 0;">${escapeHtml(copy.dueDate)}</td>
                          <td style="font-family:${FONT_STACK};font-size:15px;font-weight:600;color:#20201E;font-variant-numeric:tabular-nums;">${safeDueDate}</td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                  ${notesBlock}
                  ${attachmentsBlock}
                  ${ctaBlock}
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 4px 0 4px;font-family:${FONT_STACK};font-size:13px;line-height:1.4;color:#5C5952;">
                ${escapeHtml(copy.sentBy)}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const textLines: string[] = [
    input.isTest
      ? `${copy.testAlert}: ${input.title}`
      : `${copy.reminder}: ${input.title} (${input.alertLabel})`,
    `${copy.dueDate}: ${input.dueDate}`,
  ];
  if (trimmedNotes) {
    textLines.push("", `${copy.notes}: ${trimmedNotes}`);
  }
  if (attached.length > 0) {
    textLines.push("", `${copy.attached} (${attached.length}): ${attached.join(", ")}`);
  }
  if (skipped.length > 0) {
    textLines.push(`${copy.viewInApp}: ${skipped.join(", ")}`);
  }
  if (remindersUrl) {
    textLines.push("", `${copy.openReminders}: ${remindersUrl}`);
  }

  return {
    html,
    text: textLines.join("\n"),
  };
}
