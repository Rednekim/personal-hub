import * as Sentry from "@sentry/nextjs";

import { sentryServerOptions } from "./src/lib/sentry-server-options";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

Sentry.init({
  dsn,
  enabled: Boolean(dsn) && process.env.NODE_ENV !== "development",
  ...sentryServerOptions,
});
