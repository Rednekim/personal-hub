import type { AppLocale } from "@/lib/i18n";

const LOOPBACK_IPS = new Set([
  "127.0.0.1",
  "::1",
  "::ffff:127.0.0.1",
  "0000:0000:0000:0000:0000:0000:0000:0000",
  "::",
]);

/** Converts a raw User-Agent string into a concise browser and OS label. */
export function parseSessionDevice(
  userAgent: string | null | undefined,
  unknownLabel: string,
): string {
  const ua = userAgent?.trim();
  if (!ua) {
    return unknownLabel;
  }

  let browser: string | null = null;
  if (/Edg\//i.test(ua)) {
    browser = "Edge";
  } else if (/OPR\/|Opera/i.test(ua)) {
    browser = "Opera";
  } else if (/Firefox\//i.test(ua)) {
    browser = "Firefox";
  } else if (/Chrome\//i.test(ua) && !/Chromium\//i.test(ua)) {
    browser = "Chrome";
  } else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) {
    browser = "Safari";
  }

  let os: string | null = null;
  if (/iPhone|iPad|iPod/i.test(ua)) {
    os = "iOS";
  } else if (/Android/i.test(ua)) {
    os = "Android";
  } else if (/Windows NT/i.test(ua)) {
    os = "Windows";
  } else if (/Mac OS X|Macintosh/i.test(ua)) {
    os = "macOS";
  } else if (/Linux/i.test(ua)) {
    os = "Linux";
  }

  if (browser && os) {
    return `${browser} on ${os}`;
  }
  if (browser) {
    return browser;
  }
  if (os) {
    return os;
  }

  return ua.length > 48 ? `${ua.slice(0, 45)}...` : ua;
}

/** Normalizes loopback addresses to a readable label while preserving public IPs. */
export function formatSessionIp(
  ipAddress: string | null | undefined,
  localhostLabel: string,
): string | null {
  const ip = ipAddress?.trim();
  if (!ip) {
    return null;
  }
  if (LOOPBACK_IPS.has(ip.toLowerCase())) {
    return localhostLabel;
  }
  return ip;
}

/** Formats a session timestamp in the user's active locale. */
export function formatSessionDate(value: Date | string, locale: AppLocale): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}
