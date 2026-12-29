"use server";

import { isPasswordCompromised } from "better-auth/plugins";
import { revalidatePath } from "next/cache";

import { getDictionary } from "@/lib/i18n";
import { type ActionResult, errorText, requireActionSession } from "@/server/action-utils";
import { auth } from "@/server/auth";
import { getServerLocale } from "@/server/i18n";
import { logger } from "@/server/logger";

import { authErrorMessage } from "./lib/auth-error";
import { type SetPasswordInput, setPasswordSchema } from "./schemas";

export type AuthActionResult = ActionResult<void>;

/** Sets an initial local password for a signed-in OAuth-only user so they can also sign in with email and password. */
export async function setPasswordAction(input: SetPasswordInput): Promise<AuthActionResult> {
  const parsed = setPasswordSchema.safeParse(input);
  if (!parsed.success) {
    const mismatch = parsed.error.issues[0]?.path[0] === "confirmPassword";
    return {
      ok: false,
      error: await errorText(mismatch ? "passwordMismatch" : "invalidPassword"),
      code: "INVALID_INPUT",
    };
  }

  const authResult = await requireActionSession();
  if (!authResult.ok) {
    return { ok: false, error: authResult.error, code: "UNAUTHORIZED" };
  }

  try {
    const compromised = await isPasswordCompromised(parsed.data.newPassword);
    if (compromised) {
      return {
        ok: false,
        error: await errorText("passwordCompromised"),
        code: "PASSWORD_COMPROMISED",
      };
    }

    await auth.api.setPassword({
      body: { newPassword: parsed.data.newPassword },
      headers: authResult.headers,
    });

    revalidatePath("/account");
    return { ok: true };
  } catch (error) {
    const maybeApiError = error as { body?: { code?: string; message?: string } };
    if (maybeApiError?.body?.message) {
      const { errors } = getDictionary(await getServerLocale());
      return {
        ok: false,
        error: authErrorMessage(maybeApiError.body, errors, errors.setPasswordFailed),
        code: maybeApiError.body.code,
      };
    }
    logger.error("auth.set_password_failed", { userId: authResult.session.user.id, error });
    return { ok: false, error: await errorText("setPasswordFailed") };
  }
}
