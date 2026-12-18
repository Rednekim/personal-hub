import { headers } from "next/headers";

import { AppShell } from "@/components/layout/app-shell";
import { PublicShell } from "@/components/layout/public-shell";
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

  return (
    <AppShell userName={session.user.name} userEmail={session.user.email}>
      {children}
    </AppShell>
  );
}
