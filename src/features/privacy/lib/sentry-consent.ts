import { hasAnalyticsConsent } from "@/features/privacy/lib/consent-storage";

import type * as SentryClientApi from "./sentry-client";

/** Set once the SDK chunk has arrived, so visitors without consent never download it. */
let sentry: typeof SentryClientApi | undefined;

/**
 * Aligns the client Sentry SDK with the user's explicit cookie consent choice.
 * Downloads and initializes Sentry only after opt-in to the "analytics" category,
 * and disables an active client if the user later revokes consent. Stays off in development.
 */
export async function syncClientSentryWithConsent(): Promise<void> {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (!dsn || process.env.NODE_ENV === "development") {
    return;
  }

  if (!hasAnalyticsConsent()) {
    const client = sentry?.getClient();
    if (client) {
      client.getOptions().enabled = false;
    }
    return;
  }

  // A failed download leaves monitoring off; there is nowhere to report it.
  sentry ??= await import("./sentry-client").catch(() => undefined);
  // The user can withdraw consent while the SDK downloads.
  if (!sentry || !hasAnalyticsConsent()) {
    return;
  }

  const client = sentry.getClient();
  if (client) {
    client.getOptions().enabled = true;
  } else {
    sentry.init({
      dsn,
      enabled: true,
      tracesSampleRate: 0.1,
      // Thrown by embedded browsers and link scanners, not by the app.
      ignoreErrors: [/Object Not Found Matching Id:\d+/],
    });
  }
}

/** Reports an error to Sentry when consented, loading the SDK first if needed. */
export async function captureConsentedException(error: unknown): Promise<void> {
  await syncClientSentryWithConsent();
  if (hasAnalyticsConsent()) {
    sentry?.captureException(error);
  }
}

/**
 * Forwards Next.js router transitions to Sentry only when optional monitoring is consented.
 * Stays synchronous for `instrumentation-client.ts`; transitions before the SDK loads are dropped.
 */
export const captureConsentedRouterTransitionStart: typeof SentryClientApi.captureRouterTransitionStart =
  (...args) => {
    if (!hasAnalyticsConsent()) {
      return;
    }
    return sentry?.captureRouterTransitionStart(...args);
  };
