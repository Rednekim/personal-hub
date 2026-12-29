import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sdkImported = vi.fn();
const initMock = vi.fn();
const getClientMock = vi.fn();
const captureExceptionMock = vi.fn();
const captureRouterTransitionStartMock = vi.fn();

const cookie = (categories: string[]) =>
  `cc_cookie=${encodeURIComponent(JSON.stringify({ categories }))}`;
const analyticsAccepted = cookie(["necessary", "analytics"]);
const necessaryOnly = cookie(["necessary"]);

function setDocumentCookie(value: string) {
  vi.stubGlobal("document", { cookie: value });
}

/** Imports a fresh copy, so no test starts with the SDK already loaded. */
function loadSentryConsent() {
  return import("./sentry-consent");
}

describe("sentry-consent", () => {
  const originalDsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.resetModules();
    vi.doMock("./sentry-client", () => {
      sdkImported();
      return {
        init: initMock,
        getClient: getClientMock,
        captureException: captureExceptionMock,
        captureRouterTransitionStart: captureRouterTransitionStartMock,
      };
    });
    process.env.NEXT_PUBLIC_SENTRY_DSN = "https://example@de.sentry.io/123";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    if (originalDsn === undefined) {
      delete process.env.NEXT_PUBLIC_SENTRY_DSN;
    } else {
      process.env.NEXT_PUBLIC_SENTRY_DSN = originalDsn;
    }
  });

  it("does not download the SDK when analytics consent is missing or rejected", async () => {
    const { syncClientSentryWithConsent, captureConsentedException } = await loadSentryConsent();

    setDocumentCookie("");
    await syncClientSentryWithConsent();
    setDocumentCookie(necessaryOnly);
    await syncClientSentryWithConsent();
    await captureConsentedException(new Error("boom"));

    expect(sdkImported).not.toHaveBeenCalled();
  });

  it("stays off in development even with consent", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const { captureConsentedException } = await loadSentryConsent();

    setDocumentCookie(analyticsAccepted);
    await captureConsentedException(new Error("boom"));

    expect(sdkImported).not.toHaveBeenCalled();
  });

  it("initializes Sentry after opt-in and toggles enabled when consent changes", async () => {
    const { syncClientSentryWithConsent } = await loadSentryConsent();

    setDocumentCookie(analyticsAccepted);
    await syncClientSentryWithConsent();

    expect(initMock).toHaveBeenCalledTimes(1);
    expect(initMock).toHaveBeenCalledWith({
      dsn: "https://example@de.sentry.io/123",
      enabled: true,
      tracesSampleRate: 0.1,
      ignoreErrors: [/Object Not Found Matching Id:\d+/],
    });

    const fakeOptions = { enabled: true };
    getClientMock.mockReturnValue({ getOptions: () => fakeOptions });

    setDocumentCookie(necessaryOnly);
    await syncClientSentryWithConsent();
    expect(fakeOptions.enabled).toBe(false);

    setDocumentCookie(analyticsAccepted);
    await syncClientSentryWithConsent();
    expect(fakeOptions.enabled).toBe(true);
  });

  it("does not initialize when consent is withdrawn while the SDK downloads", async () => {
    const { syncClientSentryWithConsent } = await loadSentryConsent();

    setDocumentCookie(analyticsAccepted);
    const pending = syncClientSentryWithConsent();
    setDocumentCookie(necessaryOnly);
    await pending;

    expect(sdkImported).toHaveBeenCalled();
    expect(initMock).not.toHaveBeenCalled();
  });

  it("forwards router transitions only once the SDK has loaded and while consented", async () => {
    const { syncClientSentryWithConsent, captureConsentedRouterTransitionStart } =
      await loadSentryConsent();

    setDocumentCookie(analyticsAccepted);
    captureConsentedRouterTransitionStart("/expenses", "push");
    await syncClientSentryWithConsent();
    expect(captureRouterTransitionStartMock).not.toHaveBeenCalled();

    captureConsentedRouterTransitionStart("/reminders", "push");
    setDocumentCookie(necessaryOnly);
    captureConsentedRouterTransitionStart("/account", "push");

    expect(captureRouterTransitionStartMock.mock.calls).toEqual([["/reminders", "push"]]);
  });

  it("loads and initializes the SDK before reporting an error", async () => {
    const { captureConsentedException } = await loadSentryConsent();
    const error = new Error("boom");

    setDocumentCookie(analyticsAccepted);
    await captureConsentedException(error);

    expect(initMock).toHaveBeenCalledBefore(captureExceptionMock);
    expect(captureExceptionMock).toHaveBeenCalledWith(error);
  });
});
