import {
  captureConsentedRouterTransitionStart,
  syncClientSentryWithConsent,
} from "@/features/privacy/lib/sentry-consent";

void syncClientSentryWithConsent();

export const onRouterTransitionStart = captureConsentedRouterTransitionStart;
