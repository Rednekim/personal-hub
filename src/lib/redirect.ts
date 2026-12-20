/** Validates a relative redirect path and prevents protocol-relative or backslash open redirects. */
export function resolveSafeRedirect(rawNext: string | undefined, fallback = "/expenses"): string {
  if (!rawNext || !rawNext.startsWith("/") || rawNext.startsWith("//") || rawNext.includes("\\")) {
    return fallback;
  }

  try {
    const parsed = new URL(rawNext, "http://localhost");
    if (parsed.origin !== "http://localhost") {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}
