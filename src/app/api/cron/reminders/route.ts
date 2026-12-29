import { dispatchPendingDueAlerts } from "@/features/reminders/dispatch";
import { env } from "@/lib/env";
import { logger } from "@/server/logger";

export async function POST(request: Request): Promise<Response> {
  const configuredSecret = env.CRON_SECRET;
  if (configuredSecret) {
    const authHeader = request.headers.get("authorization");
    if (authHeader !== `Bearer ${configuredSecret}`) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }
  } else if (process.env.NODE_ENV === "production") {
    logger.warn("cron.reminders_missing_secret");
    return Response.json({ error: "Cron secret is not configured" }, { status: 503 });
  }

  const summary = await dispatchPendingDueAlerts();
  return Response.json({ ok: true, ...summary });
}
