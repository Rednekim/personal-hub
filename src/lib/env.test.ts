import { describe, expect, it } from "vitest";

import { validateEnvInput } from "./env-schema";

describe("environment validation", () => {
  it("fails immediately when required environment variables are missing or invalid", () => {
    expect(() =>
      validateEnvInput({
        DATABASE_URL: "",
        BETTER_AUTH_SECRET: "short",
        NEXT_PUBLIC_APP_URL: "not-a-url",
      }),
    ).toThrow();
  });

  it("accepts a local configuration with optional OAuth, email, push, AI, Sentry, and Turnstile keys omitted", () => {
    const parsed = validateEnvInput({
      DATABASE_URL: "postgresql://user:pass@ep-example.eu-central-1.aws.neon.tech/neondb",
      BETTER_AUTH_SECRET: "a".repeat(32),
      BETTER_AUTH_URL: "http://localhost:3000",
      BETTER_AUTH_API_KEY: "",
      NEXT_PUBLIC_APP_URL: "http://localhost:3000",
      GOOGLE_CLIENT_ID: "",
      GOOGLE_CLIENT_SECRET: "",
      RESEND_API_KEY: "",
      TURNSTILE_SECRET_KEY: "",
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
      VAPID_PUBLIC_KEY: "",
      VAPID_PRIVATE_KEY: "",
      AI_PARSER_API_KEY: "",
      NEXT_PUBLIC_SENTRY_DSN: "",
      SENTRY_AUTH_TOKEN: "",
    });

    expect(parsed.DATABASE_URL).toContain("eu-central-1");
    expect(parsed.GOOGLE_CLIENT_ID).toBeUndefined();
    expect(parsed.RESEND_API_KEY).toBeUndefined();
    expect(parsed.TURNSTILE_SECRET_KEY).toBeUndefined();
    expect(parsed.NEXT_PUBLIC_TURNSTILE_SITE_KEY).toBeUndefined();
    expect(parsed.VAPID_PUBLIC_KEY).toBeUndefined();
    expect(parsed.NEXT_PUBLIC_SENTRY_DSN).toBeUndefined();
  });

  it("accepts optional Turnstile keys when provided", () => {
    const parsed = validateEnvInput({
      DATABASE_URL: "postgresql://user:pass@ep-example.eu-central-1.aws.neon.tech/neondb",
      BETTER_AUTH_SECRET: "a".repeat(32),
      BETTER_AUTH_URL: "http://localhost:3000",
      NEXT_PUBLIC_APP_URL: "http://localhost:3000",
      TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
    });

    expect(parsed.TURNSTILE_SECRET_KEY).toBe("1x0000000000000000000000000000000AA");
    expect(parsed.NEXT_PUBLIC_TURNSTILE_SITE_KEY).toBe("1x00000000000000000000AA");
  });
});
