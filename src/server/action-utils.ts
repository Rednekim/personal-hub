import { headers } from "next/headers";
import type { z } from "zod";

import { type Dictionary, getDictionary } from "@/lib/i18n";
import { auth, getServerSession } from "@/server/auth";
import { getServerLocale } from "@/server/i18n";

export type ActionResult<T = void> =
  | (T extends void ? { ok: true } : { ok: true; data: T })
  | { ok: false; error: string; fieldErrors?: Record<string, string>; code?: string };

/** Names one of the translated Server Action error messages. */
export type ErrorKey = keyof Dictionary["errors"];

/** Returns an error message in the language of the current request. */
export async function errorText(key: ErrorKey): Promise<string> {
  return getDictionary(await getServerLocale()).errors[key];
}

export interface RequireActionSessionOptions {
  unauthenticatedError?: ErrorKey;
  disableCookieCache?: boolean;
}

export type ActionSessionResult =
  | {
      ok: true;
      session: NonNullable<Awaited<ReturnType<typeof getServerSession>>>;
      headers: Awaited<ReturnType<typeof headers>>;
    }
  | { ok: false; error: string };

/** Resolves the authenticated session for a Server Action, reusing getServerSession by default. */
export async function requireActionSession(
  options?: ErrorKey | RequireActionSessionOptions,
): Promise<ActionSessionResult> {
  const normalized =
    typeof options === "string" ? { unauthenticatedError: options } : (options ?? {});
  const requestHeaders = await headers();
  const session = normalized.disableCookieCache
    ? await auth.api.getSession({
        headers: requestHeaders,
        query: { disableCookieCache: true },
      })
    : await getServerSession();

  if (!session) {
    const key = normalized.unauthenticatedError ?? "unauthenticated";
    return { ok: false, error: await errorText(key) };
  }

  return { ok: true, session, headers: requestHeaders };
}

/** Extracts the first Zod validation message for each top-level field path. */
export function extractZodFieldErrors(error: z.ZodError): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (typeof key === "string" && !fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  return fieldErrors;
}
