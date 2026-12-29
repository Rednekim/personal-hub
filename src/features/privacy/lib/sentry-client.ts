/**
 * The browser Sentry calls the app uses, imported on demand by `sentry-consent.ts`.
 * Importing "@sentry/nextjs" directly would keep the whole SDK in the lazy chunk.
 */
export { captureException, captureRouterTransitionStart, getClient, init } from "@sentry/nextjs";
