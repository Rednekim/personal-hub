import type { Dictionary } from "@/lib/i18n";

/** Picks the signed-out /account subtitle based on the validated post-login destination. */
export function resolveSignedOutSubtitle(requestedNext: string | undefined, t: Dictionary): string {
  if (!requestedNext) {
    return t.auth.signedOutSubtitle;
  }
  const pathname = requestedNext.split(/[?#]/, 1)[0] ?? "";
  if (pathname === "/expenses" || pathname.startsWith("/expenses/")) {
    return t.auth.redirectSubtitleExpenses;
  }
  if (pathname === "/reminders" || pathname.startsWith("/reminders/")) {
    return t.auth.redirectSubtitleReminders;
  }
  return t.auth.signedOutSubtitle;
}
