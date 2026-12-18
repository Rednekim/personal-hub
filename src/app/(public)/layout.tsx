import { PublicShell } from "@/components/layout/public-shell";
import { getServerLocale } from "@/server/i18n";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const locale = await getServerLocale();
  return <PublicShell locale={locale}>{children}</PublicShell>;
}
