import * as Sentry from "@sentry/nextjs/cloudflare";

import handler from "./.open-next/worker.js";
import { sentryServerOptions } from "./src/lib/sentry-server-options";

const worker = {
  ...handler,
  /** Triggers the reminder route. A failed run throws, so Sentry records it. */
  async scheduled(
    _controller: { scheduledTime: number; cron: string },
    cfEnv: Parameters<typeof handler.fetch>[1],
  ) {
    const selfService = cfEnv.WORKER_SELF_REFERENCE;
    if (!selfService) {
      throw new Error("Cron run failed: WORKER_SELF_REFERENCE binding is missing.");
    }

    const headers: Record<string, string> = {};
    if (typeof cfEnv.CRON_SECRET === "string" && cfEnv.CRON_SECRET.length > 0) {
      headers.Authorization = `Bearer ${cfEnv.CRON_SECRET}`;
    }

    const res = await selfService.fetch(
      new Request("https://personalhub.internal/api/cron/reminders", { method: "POST", headers }),
    );
    await res.text();
    if (!res.ok) {
      throw new Error(`Cron run failed: the reminder route returned ${res.status}.`);
    }
  },
};

export default Sentry.withSentry((cfEnv) => {
  const dsn =
    typeof cfEnv.NEXT_PUBLIC_SENTRY_DSN === "string" && cfEnv.NEXT_PUBLIC_SENTRY_DSN.length > 0
      ? cfEnv.NEXT_PUBLIC_SENTRY_DSN
      : process.env.NEXT_PUBLIC_SENTRY_DSN;

  return {
    dsn,
    enabled: Boolean(dsn),
    ...sentryServerOptions,
    integrations: [Sentry.cronTriggersIntegration()],
  };
}, worker);
