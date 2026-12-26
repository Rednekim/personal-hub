import {
  captureConsentedRouterTransitionStart,
  syncClientSentryWithConsent,
} from "@/features/privacy/lib/sentry-consent";

syncClientSentryWithConsent();

export const onRouterTransitionStart = captureConsentedRouterTransitionStart;
