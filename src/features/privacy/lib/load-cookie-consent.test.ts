import { beforeEach, describe, expect, it, vi } from "vitest";

const { runMock, setLanguageMock, showPreferencesMock, syncMock } = vi.hoisted(() => ({
  runMock: vi.fn(),
  setLanguageMock: vi.fn(),
  showPreferencesMock: vi.fn(),
  syncMock: vi.fn(),
}));

vi.mock("vanilla-cookieconsent", () => ({
  run: runMock,
  setLanguage: setLanguageMock,
  showPreferences: showPreferencesMock,
}));
vi.mock("vanilla-cookieconsent/dist/cookieconsent.css", () => ({}));
vi.mock("@/features/privacy/lib/sentry-consent", () => ({
  syncClientSentryWithConsent: syncMock,
}));

async function loadModule() {
  vi.resetModules();
  return import("./load-cookie-consent");
}

describe("load-cookie-consent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    runMock.mockResolvedValue(undefined);
    setLanguageMock.mockResolvedValue(true);
  });

  it("loads and initializes once, then reuses the cached promise", async () => {
    const mod = await loadModule();
    expect(mod.isCookieConsentLoaded()).toBe(false);

    await Promise.all([mod.loadAndInitCookieConsent("it"), mod.loadAndInitCookieConsent("it")]);

    expect(mod.isCookieConsentLoaded()).toBe(true);
    expect(runMock).toHaveBeenCalledTimes(1);
    expect(runMock.mock.calls[0]?.[0].language.default).toBe("it");
    expect(setLanguageMock).toHaveBeenCalledWith("it", true);
  });

  it("syncs Sentry when consent is given or changed", async () => {
    const mod = await loadModule();
    await mod.loadAndInitCookieConsent("en");

    const config = runMock.mock.calls[0]?.[0];
    config.onConsent();
    config.onChange();
    expect(syncMock).toHaveBeenCalledTimes(2);
  });

  it("opens the preferences modal after loading", async () => {
    const mod = await loadModule();
    await mod.openCookiePreferences("en");
    expect(showPreferencesMock).toHaveBeenCalledTimes(1);
  });

  it("updates the language only when already loaded", async () => {
    const mod = await loadModule();
    await mod.setLoadedCookieConsentLanguage("it");
    expect(setLanguageMock).not.toHaveBeenCalled();

    await mod.loadAndInitCookieConsent("en");
    setLanguageMock.mockClear();
    await mod.setLoadedCookieConsentLanguage("it");
    expect(setLanguageMock).toHaveBeenCalledWith("it", true);
  });

  it("clears the cached promise when initialization fails so it can retry", async () => {
    runMock.mockRejectedValueOnce(new Error("boom"));
    const mod = await loadModule();

    await expect(mod.loadAndInitCookieConsent("en")).rejects.toThrow("boom");
    expect(mod.isCookieConsentLoaded()).toBe(false);

    await mod.loadAndInitCookieConsent("en");
    expect(mod.isCookieConsentLoaded()).toBe(true);
  });
});
