import { AppShell } from "@/components/layout/app-shell";
import { PublicShell } from "@/components/layout/public-shell";
import { getOverdueReminderCount } from "@/features/reminders/queries";
import { getServerSession } from "@/server/auth";
import { getServerLocale } from "@/server/i18n";
import { logger } from "@/server/logger";

export default async function AppGroupLayout({ children }: { children: React.ReactNode }) {
  const [session, locale] = await Promise.all([getServerSession(), getServerLocale()]);

  if (!session) {
    return <PublicShell locale={locale}>{children}</PublicShell>;
  }

  const overdueCountPromise = getOverdueReminderCount(session.user.id).catch((error) => {
    logger.warn("layout.overdue_count_failed", { userId: session.user.id, error });
    return 0;
  });

  return (
    <AppShell
      userName={session.user.name}
      userEmail={session.user.email}
      overdueCountPromise={overdueCountPromise}
    >
      {children}
    </AppShell>
  );
}
