import { beforeEach, describe, expect, it, vi } from "vitest";

const mockEnv = {
  BETTER_AUTH_URL: "https://personal-hub.example.com",
  BETTER_AUTH_SECRET: "a".repeat(32),
  BETTER_AUTH_API_KEY: undefined as string | undefined,
  GOOGLE_CLIENT_ID: undefined as string | undefined,
  GOOGLE_CLIENT_SECRET: undefined as string | undefined,
  TURNSTILE_SECRET_KEY: undefined as string | undefined,
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: undefined as string | undefined,
};

vi.mock("@/lib/env", () => ({
  env: mockEnv,
}));

vi.mock("@/server/db", () => ({
  db: {},
}));

describe("server auth configuration", () => {
  beforeEach(() => {
    vi.resetModules();
    mockEnv.BETTER_AUTH_URL = "https://personal-hub.example.com";
    mockEnv.BETTER_AUTH_API_KEY = undefined;
    mockEnv.GOOGLE_CLIENT_ID = undefined;
    mockEnv.GOOGLE_CLIENT_SECRET = undefined;
    mockEnv.TURNSTILE_SECRET_KEY = undefined;
    mockEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY = undefined;
  });

  it("disables Turnstile when keys are unset and keeps nextCookies last", async () => {
    const { auth, isTurnstileConfigured } = await import("./index");
    const pluginIds = (auth.options.plugins ?? []).map((plugin) => plugin.id);

    expect(isTurnstileConfigured).toBe(false);
    expect(pluginIds).toContain("have-i-been-pwned");
    expect(pluginIds).toContain("two-factor");
    expect(pluginIds).not.toContain("captcha");
    expect(pluginIds.at(-1)).toBe("next-cookies");
    expect(auth.options.account?.encryptOAuthTokens).toBe(true);
    expect(auth.options.account?.accountLinking).toEqual({
      enabled: true,
      trustedProviders: ["google"],
      requireLocalEmailVerified: false,
    });
  });

  it("enables Turnstile when both site and secret keys are configured", async () => {
    mockEnv.TURNSTILE_SECRET_KEY = "test-secret";
    mockEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY = "test-site-key";

    const { auth, isTurnstileConfigured } = await import("./index");
    const pluginIds = (auth.options.plugins ?? []).map((plugin) => plugin.id);

    expect(isTurnstileConfigured).toBe(true);
    expect(pluginIds).toContain("captcha");
    expect(pluginIds.at(-1)).toBe("next-cookies");
  });
});
