import { headers } from "next/headers";
import type { z } from "zod";

import { auth, getServerSession } from "@/server/auth";

export type ActionResult<T = void> =
  | (T extends void ? { ok: true } : { ok: true; data: T })
  | { ok: false; error: string; fieldErrors?: Record<string, string>; code?: string };

export interface RequireActionSessionOptions {
  unauthenticatedError?: string;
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
  options?: string | RequireActionSessionOptions,
): Promise<ActionSessionResult> {
  const normalized =
    typeof options === "string" ? { unauthenticatedError: options } : (options ?? {});
  const unauthenticatedError = normalized.unauthenticatedError ?? "Authentication required.";
  const requestHeaders = await headers();
  const session = normalized.disableCookieCache
    ? await auth.api.getSession({
        headers: requestHeaders,
        query: { disableCookieCache: true },
      })
    : await getServerSession();

  if (!session) {
    return { ok: false, error: unauthenticatedError };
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
