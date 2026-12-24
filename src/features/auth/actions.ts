"use server";

import { isPasswordCompromised } from "better-auth/plugins";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { auth } from "@/server/auth";
import { logger } from "@/server/logger";

import { type SetPasswordInput, setPasswordSchema } from "./schemas";

export type AuthActionResult = { ok: true } | { ok: false; error: string; code?: string };

/** Sets an initial local password for a signed-in OAuth-only user so they can also sign in with email and password. */
export async function setPasswordAction(input: SetPasswordInput): Promise<AuthActionResult> {
  const parsed = setPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid password.",
      code: "INVALID_INPUT",
    };
  }

  const requestHeaders = await headers();
  const currentSession = await auth.api.getSession({ headers: requestHeaders });
  if (!currentSession) {
    return { ok: false, error: "Authentication required.", code: "UNAUTHORIZED" };
  }

  try {
    const compromised = await isPasswordCompromised(parsed.data.newPassword);
    if (compromised) {
      return {
        ok: false,
        error: "This password appeared in a data breach. Choose a different password.",
        code: "PASSWORD_COMPROMISED",
      };
    }

    await auth.api.setPassword({
      body: { newPassword: parsed.data.newPassword },
      headers: requestHeaders,
    });

    revalidatePath("/account");
    return { ok: true };
  } catch (error) {
    const maybeApiError = error as { body?: { code?: string; message?: string } };
    if (maybeApiError?.body?.message) {
      return {
        ok: false,
        error: maybeApiError.body.message,
        code: maybeApiError.body.code,
      };
    }
    logger.error("auth.set_password_failed", { userId: currentSession.user.id, error });
    return { ok: false, error: "Could not set password." };
  }
}
