import type { Breadcrumb, ErrorEvent } from "@sentry/nextjs";

import { cleanErrorMessage } from "./error-message";

/**
 * Privacy options shared by every server-side Sentry client. Server reporting does not depend
 * on cookie consent, so no request data, user data or console output may leave the app.
 */
export const sentryServerOptions = {
  tracesSampleRate: 0.1,
  // Headers carry the client IP, location and the referring URL with its query.
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpBodies: [],
    httpHeaders: false,
    urlQueryParams: false,
  },
  beforeBreadcrumb: (breadcrumb: Breadcrumb) =>
    breadcrumb.category === "console" ? null : breadcrumb,
  // Covers unhandled errors, which reach Sentry without passing through the logger.
  beforeSend: (event: ErrorEvent) => {
    for (const exception of event.exception?.values ?? []) {
      if (exception.value) {
        exception.value = cleanErrorMessage(exception.value);
      }
    }
    delete event.contexts?.culture;
    return event;
  },
  // Next.js copies a failed request's error message onto its span.
  beforeSendSpan: <Span extends { attributes?: Record<string, unknown> }>(span: Span) => {
    const status = span.attributes?.["sentry.status.message"];
    if (span.attributes && typeof status === "string") {
      span.attributes["sentry.status.message"] = cleanErrorMessage(status);
    }
    // Set regardless of `dataCollection`: the browser and the visitor's time zone.
    delete span.attributes?.["user_agent.original"];
    delete span.attributes?.["culture.timezone"];
    return span;
  },
};
