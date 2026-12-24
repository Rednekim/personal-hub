import { headers } from "next/headers";

import { AppShell } from "@/components/layout/app-shell";
import { PublicShell } from "@/components/layout/public-shell";
import { getOverdueReminderCount } from "@/features/reminders/queries";
import { auth } from "@/server/auth";
import { getServerLocale } from "@/server/i18n";

export default async function AppGroupLayout({ children }: { children: React.ReactNode }) {
  const requestHeaders = await headers();
  const [session, locale] = await Promise.all([
    auth.api.getSession({ headers: requestHeaders }),
    getServerLocale(),
  ]);

  if (!session) {
    return <PublicShell locale={locale}>{children}</PublicShell>;
  }

  const overdueRemindersCount = await getOverdueReminderCount(session.user.id);

  return (
    <AppShell
      userName={session.user.name}
      userEmail={session.user.email}
      overdueRemindersCount={overdueRemindersCount}
    >
      {children}
    </AppShell>
  );
}
