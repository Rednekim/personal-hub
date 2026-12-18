declare module "*/.open-next/worker.js" {
  interface OpenNextWorkerEnv extends Record<string, unknown> {
    NEXT_PUBLIC_SENTRY_DSN?: string;
    CRON_SECRET?: string;
    WORKER_SELF_REFERENCE?: {
      fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
    };
  }

  interface OpenNextExecutionContext {
    waitUntil(promise: Promise<unknown>): void;
    passThroughOnException(): void;
  }

  interface OpenNextWorkerHandler {
    fetch: (
      request: Request,
      env: OpenNextWorkerEnv,
      ctx: OpenNextExecutionContext,
    ) => Promise<Response>;
  }

  const handler: OpenNextWorkerHandler;
  export default handler;
}
