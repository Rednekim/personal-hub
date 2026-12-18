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

  it("accepts a local configuration with optional OAuth, email, push, AI, and Sentry keys omitted", () => {
    const parsed = validateEnvInput({
      DATABASE_URL: "postgresql://user:pass@ep-example.eu-central-1.aws.neon.tech/neondb",
      BETTER_AUTH_SECRET: "a".repeat(32),
      BETTER_AUTH_URL: "http://localhost:3000",
      BETTER_AUTH_API_KEY: "",
      NEXT_PUBLIC_APP_URL: "http://localhost:3000",
      GOOGLE_CLIENT_ID: "",
      GOOGLE_CLIENT_SECRET: "",
      RESEND_API_KEY: "",
      VAPID_PUBLIC_KEY: "",
      VAPID_PRIVATE_KEY: "",
      AI_PARSER_API_KEY: "",
      NEXT_PUBLIC_SENTRY_DSN: "",
      SENTRY_AUTH_TOKEN: "",
    });

    expect(parsed.DATABASE_URL).toContain("eu-central-1");
    expect(parsed.GOOGLE_CLIENT_ID).toBeUndefined();
    expect(parsed.RESEND_API_KEY).toBeUndefined();
    expect(parsed.VAPID_PUBLIC_KEY).toBeUndefined();
    expect(parsed.NEXT_PUBLIC_SENTRY_DSN).toBeUndefined();
  });
});
