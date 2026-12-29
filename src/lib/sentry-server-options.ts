import type { Breadcrumb, ErrorEvent } from "@sentry/nextjs";

import { cleanErrorMessage } from "./error-message";

/**
 * Privacy options shared by every server-side Sentry client. Server reporting does not depend
 * on cookie consent, so no request data, user data or console output may leave the app.
 */
export const sentryServerOptions = {
  tracesSampleRate: 0.1,
  dataCollection: { userInfo: false, cookies: false, httpBodies: [], urlQueryParams: false },
  beforeBreadcrumb: (breadcrumb: Breadcrumb) =>
    breadcrumb.category === "console" ? null : breadcrumb,
  // Covers unhandled errors, which reach Sentry without passing through the logger.
  beforeSend: (event: ErrorEvent) => {
    for (const exception of event.exception?.values ?? []) {
      if (exception.value) {
        exception.value = cleanErrorMessage(exception.value);
      }
    }
    return event;
  },
};
