import { cookies } from "next/headers";
import { z } from "zod";

import { LOCALE_COOKIE_NAME, SUPPORTED_LOCALES } from "@/lib/i18n";

const setLocaleSchema = z.object({
  locale: z.enum(SUPPORTED_LOCALES),
});

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = setLocaleSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ ok: false, error: "Unsupported locale." }, { status: 400 });
  }

  const cookieStore = await cookies();
  cookieStore.set(LOCALE_COOKIE_NAME, parsed.data.locale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    httpOnly: false,
  });

  return Response.json({ ok: true, locale: parsed.data.locale });
}
