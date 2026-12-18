import * as Sentry from "@sentry/nextjs/cloudflare";

import handler from "./.open-next/worker.js";

const sentryHandler = Sentry.withSentry((cfEnv) => {
  const dsn =
    typeof cfEnv.NEXT_PUBLIC_SENTRY_DSN === "string" && cfEnv.NEXT_PUBLIC_SENTRY_DSN.length > 0
      ? cfEnv.NEXT_PUBLIC_SENTRY_DSN
      : process.env.NEXT_PUBLIC_SENTRY_DSN;

  return {
    dsn,
    enabled: Boolean(dsn),
    tracesSampleRate: 0.1,
  };
}, handler);

const worker = {
  ...sentryHandler,
  async scheduled(
    _controller: { scheduledTime: number; cron: string },
    cfEnv: {
      CRON_SECRET?: string;
      WORKER_SELF_REFERENCE?: {
        fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
      };
    },
    ctx: { waitUntil: (promise: Promise<unknown>) => void },
  ) {
    const selfService = cfEnv.WORKER_SELF_REFERENCE;
    if (!selfService) {
      return;
    }

    const headers: Record<string, string> = {};
    if (typeof cfEnv.CRON_SECRET === "string" && cfEnv.CRON_SECRET.length > 0) {
      headers.Authorization = `Bearer ${cfEnv.CRON_SECRET}`;
    }

    const job = selfService
      .fetch(
        new Request("https://personalhub.internal/api/cron/reminders", { method: "POST", headers }),
      )
      .then((res) => res.text())
      .catch(() => undefined);

    ctx.waitUntil(job);
  },
};

export default worker;
