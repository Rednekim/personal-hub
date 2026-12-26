import * as Sentry from "@sentry/nextjs";

import { hasAnalyticsConsent } from "@/features/privacy/lib/consent-storage";

/**
 * Aligns the client Sentry SDK with the user's explicit cookie consent choice.
 * Initializes Sentry only after opt-in to the "analytics" category, and disables
 * an active client if the user later revokes consent.
 */
export function syncClientSentryWithConsent(): void {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (!dsn) {
    return;
  }

  const consented = hasAnalyticsConsent();
  const client = Sentry.getClient();

  if (consented) {
    if (client) {
      client.getOptions().enabled = true;
    } else {
      Sentry.init({
        dsn,
        enabled: true,
        tracesSampleRate: 0.1,
      });
    }
    return;
  }

  if (client) {
    client.getOptions().enabled = false;
  }
}

/** Forwards Next.js router transitions to Sentry only when optional monitoring is consented. */
export const captureConsentedRouterTransitionStart: typeof Sentry.captureRouterTransitionStart = (
  ...args
) => {
  if (!hasAnalyticsConsent()) {
    return;
  }
  return Sentry.captureRouterTransitionStart(...args);
};
