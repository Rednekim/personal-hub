import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { initMock, getClientMock, captureRouterTransitionStartMock } = vi.hoisted(() => ({
  initMock: vi.fn(),
  getClientMock: vi.fn(),
  captureRouterTransitionStartMock: vi.fn(),
}));

vi.mock("@sentry/nextjs", () => ({
  init: initMock,
  getClient: getClientMock,
  captureRouterTransitionStart: captureRouterTransitionStartMock,
}));

import {
  captureConsentedRouterTransitionStart,
  syncClientSentryWithConsent,
} from "./sentry-consent";

function setDocumentCookie(cookie: string) {
  vi.stubGlobal("document", { cookie });
}

describe("sentry-consent", () => {
  const originalDsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SENTRY_DSN = "https://example@de.sentry.io/123";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalDsn === undefined) {
      delete process.env.NEXT_PUBLIC_SENTRY_DSN;
    } else {
      process.env.NEXT_PUBLIC_SENTRY_DSN = originalDsn;
    }
  });

  it("does not initialize Sentry when analytics consent is missing or rejected", () => {
    getClientMock.mockReturnValue(undefined);
    setDocumentCookie("");
    syncClientSentryWithConsent();
    expect(initMock).not.toHaveBeenCalled();

    const necessaryOnly = encodeURIComponent(JSON.stringify({ categories: ["necessary"] }));
    setDocumentCookie(`cc_cookie=${necessaryOnly}`);
    syncClientSentryWithConsent();
    expect(initMock).not.toHaveBeenCalled();
  });

  it("initializes Sentry after opt-in and toggles enabled when consent changes", () => {
    const analyticsAccepted = encodeURIComponent(
      JSON.stringify({ categories: ["necessary", "analytics"] }),
    );
    const necessaryOnly = encodeURIComponent(JSON.stringify({ categories: ["necessary"] }));

    getClientMock.mockReturnValue(undefined);
    setDocumentCookie(`cc_cookie=${analyticsAccepted}`);
    syncClientSentryWithConsent();

    expect(initMock).toHaveBeenCalledTimes(1);
    expect(initMock).toHaveBeenCalledWith({
      dsn: "https://example@de.sentry.io/123",
      enabled: true,
      tracesSampleRate: 0.1,
    });

    const fakeOptions = { enabled: true };
    getClientMock.mockReturnValue({ getOptions: () => fakeOptions });

    setDocumentCookie(`cc_cookie=${necessaryOnly}`);
    syncClientSentryWithConsent();
    expect(fakeOptions.enabled).toBe(false);

    setDocumentCookie(`cc_cookie=${analyticsAccepted}`);
    syncClientSentryWithConsent();
    expect(fakeOptions.enabled).toBe(true);
  });

  it("gates router transition capture behind analytics consent", () => {
    setDocumentCookie("");
    captureConsentedRouterTransitionStart("/expenses", "push");
    expect(captureRouterTransitionStartMock).not.toHaveBeenCalled();

    const analyticsAccepted = encodeURIComponent(
      JSON.stringify({ categories: ["necessary", "analytics"] }),
    );
    setDocumentCookie(`cc_cookie=${analyticsAccepted}`);
    captureConsentedRouterTransitionStart("/expenses", "push");
    expect(captureRouterTransitionStartMock).toHaveBeenCalledWith("/expenses", "push");
  });
});
