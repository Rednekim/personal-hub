import { env } from "@/lib/env";

export function GET(): Response {
  const baseUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");

  const body = `# PersonalHub

> Private personal expenses tracker and deadline reminders hub built on Cloudflare Workers, Neon Frankfurt PostgreSQL, Cloudflare R2 EU, and EU GDPR / Swiss nDSG defaults.

## Public routes
- [Home](${baseUrl}/): Product overview for the expenses tracker, reminders hub, and European data residency baseline.
- [Privacy Policy](${baseUrl}/privacy): EU GDPR and Swiss nDSG/nLPD disclosures, cookie controls, push tickle privacy, and processor residency.
- [Account](${baseUrl}/account): Sign in, JSON data export, and permanent account deletion.

## Authenticated workspace routes
- /expenses: CSV and PDF statement import with duplicate protection, weekly/monthly spending charts, and category/merchant breakdowns.
- /reminders: Multi-alert deadline reminders, one-off reminders, inline image/PDF attachments, and email/Web Push notifications.

## Architecture summary
- Rendering: React Server Components by default with fixed-height Suspense skeletons.
- Database: Drizzle ORM over Neon serverless HTTP driver in eu-central-1 (Frankfurt).
- Storage & Cron: Cloudflare R2 EU bucket with local dev fallback, plus Cloudflare Workers Cron Triggers.
- Authentication: Better Auth (email/password and optional Google OAuth).
`;

  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
