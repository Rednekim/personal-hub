import type { Dictionary } from "@/lib/i18n";

const KEY_BY_CODE: Partial<Record<string, keyof Dictionary["errors"]>> = {
  INVALID_EMAIL_OR_PASSWORD: "wrongCredentials",
  INVALID_PASSWORD: "wrongPassword",
  PASSWORD_COMPROMISED: "passwordCompromised",
  USER_ALREADY_EXISTS: "userExists",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "userExists",
  MISSING_RESPONSE: "captchaFailed",
  VERIFICATION_FAILED: "captchaFailed",
  TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: "twoFactorExpired",
  ACCOUNT_TEMPORARILY_LOCKED: "tooManyAttempts",
  INVALID_TWO_FACTOR_COOKIE: "twoFactorExpired",
  INVALID_CODE: "wrongCode",
  INVALID_BACKUP_CODE: "wrongBackupCode",
};

/** Translates a Better Auth error by its code. Its own messages are English, so they are not shown. */
export function authErrorMessage(
  error: { code?: string | null; status?: number },
  messages: Dictionary["errors"],
  fallback: string,
): string {
  const key = error.status === 429 ? "tooManyAttempts" : KEY_BY_CODE[error.code ?? ""];
  return key ? messages[key] : fallback;
}
