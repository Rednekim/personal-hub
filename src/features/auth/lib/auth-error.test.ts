import { describe, expect, it } from "vitest";

import { getDictionary } from "@/lib/i18n";

import { authErrorMessage } from "./auth-error";

const { errors } = getDictionary("it");

describe("authErrorMessage", () => {
  it.each([
    [{ code: "INVALID_EMAIL_OR_PASSWORD", status: 401 }, errors.wrongCredentials],
    [{ code: "INVALID_TWO_FACTOR_COOKIE", status: 401 }, errors.twoFactorExpired],
    [{ status: 429 }, errors.tooManyAttempts],
    // Better Auth has cancelled the sign-in by then.
    [{ code: "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE", status: 400 }, errors.twoFactorExpired],
    [{ code: "SOMETHING_NEW", status: 400 }, "fallback"],
    [{}, "fallback"],
  ])("maps %o", (error, expected) => {
    expect(authErrorMessage(error, errors, "fallback")).toBe(expected);
  });
});
