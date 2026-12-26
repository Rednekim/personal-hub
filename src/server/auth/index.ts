import { dash } from "@better-auth/infra";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { admin, captcha, haveIBeenPwned, twoFactor } from "better-auth/plugins";
import { headers } from "next/headers";
import { cache } from "react";

import { env } from "@/lib/env";
import { db } from "@/server/db";
import * as schema from "@/server/db/schema";

export const isGoogleAuthConfigured = Boolean(
  env.GOOGLE_CLIENT_ID &&
  env.GOOGLE_CLIENT_SECRET &&
  !env.GOOGLE_CLIENT_ID.startsWith("your-") &&
  !env.GOOGLE_CLIENT_SECRET.startsWith("your-"),
);

export const isTurnstileConfigured = Boolean(
  env.TURNSTILE_SECRET_KEY && env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
);

const authHostname = (() => {
  try {
    return new URL(env.BETTER_AUTH_URL).hostname;
  } catch {
    return undefined;
  }
})();

export const auth = betterAuth({
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema,
  }),
  session: {
    cookieCache: {
      enabled: true,
      maxAge: 5 * 60,
    },
  },
  account: {
    encryptOAuthTokens: true,
    accountLinking: {
      enabled: true,
      trustedProviders: ["google"],
      // Email/password sign-ups are not email-verified yet; allow Google (which verifies email
      // ownership) to link into an existing account with the same email. Remove once email
      // verification is enabled for local sign-ups.
      requireLocalEmailVerified: false,
    },
  },
  emailAndPassword: {
    enabled: true,
  },
  ...(isGoogleAuthConfigured && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
    ? {
        socialProviders: {
          google: {
            clientId: env.GOOGLE_CLIENT_ID,
            clientSecret: env.GOOGLE_CLIENT_SECRET,
          },
        },
      }
    : {}),
  user: {
    additionalFields: {
      defaultCurrency: {
        type: "string",
        defaultValue: "EUR",
        required: false,
        input: false,
      },
    },
    deleteUser: {
      enabled: true,
    },
  },
  plugins: [
    admin(),
    haveIBeenPwned(),
    twoFactor({
      issuer: "PersonalHub",
    }),
    ...(isTurnstileConfigured && env.TURNSTILE_SECRET_KEY && authHostname
      ? [
          captcha({
            provider: "cloudflare-turnstile",
            secretKey: env.TURNSTILE_SECRET_KEY,
            allowedHostnames: [authHostname],
            endpoints: ["/sign-up/email", "/sign-in/email"],
          }),
        ]
      : []),
    ...(env.BETTER_AUTH_API_KEY ? [dash({ apiKey: env.BETTER_AUTH_API_KEY })] : []),
    nextCookies(),
  ],
});

/** Request-memoized Better Auth session reader for Server Components and layouts. */
export const getServerSession = cache(async () => {
  const requestHeaders = await headers();
  return auth.api.getSession({ headers: requestHeaders });
});
