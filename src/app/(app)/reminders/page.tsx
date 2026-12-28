import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { RemindersSkeleton } from "@/features/reminders/components/reminders-skeleton";
import { RemindersWorkspace } from "@/features/reminders/components/reminders-workspace";
import { getRemindersPageData } from "@/features/reminders/queries";
import { getDictionary } from "@/lib/i18n";
import { getServerSession } from "@/server/auth";
import { getServerLocale } from "@/server/i18n";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  const t = getDictionary(locale);

  return {
    title: t.reminders.title,
    description: t.reminders.subtitle,
  };
}

async function RemindersContent({ userId }: { userId: string }) {
  const [data, initialNowMs] = [await getRemindersPageData(userId), Date.now()];
  return <RemindersWorkspace data={data} initialNowMs={initialNowMs} />;
}

export default async function RemindersPage() {
  const session = await getServerSession();
  if (!session) {
    redirect("/account?next=/reminders");
  }

  return (
    <Suspense fallback={<RemindersSkeleton />}>
      <RemindersContent userId={session.user.id} />
    </Suspense>
  );
}
