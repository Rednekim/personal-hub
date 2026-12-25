import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { ExpensesOverview } from "@/features/expenses/components/expenses-overview";
import { ExpensesSkeleton } from "@/features/expenses/components/expenses-skeleton";
import { getExpensesPageData } from "@/features/expenses/queries";
import { expenseFilterSchema } from "@/features/expenses/schemas";
import { type AppLocale, getDictionary } from "@/lib/i18n";
import { auth } from "@/server/auth";
import { getServerLocale } from "@/server/i18n";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  const t = getDictionary(locale);

  return {
    title: t.expenses.title,
    description: t.home.expensesDesc,
  };
}

interface ExpensesSearchParams {
  month?: string;
  tab?: string;
  sort?: string;
  groupBy?: string;
  breakdownBy?: string;
  category?: string;
  merchant?: string;
  q?: string;
}

async function ExpensesContent({
  userId,
  rawSearchParams,
  locale,
}: {
  userId: string;
  rawSearchParams: ExpensesSearchParams;
  locale: AppLocale;
}) {
  const parsed = expenseFilterSchema.safeParse({
    month: rawSearchParams.month || undefined,
    tab: rawSearchParams.tab || "transactions",
    sort: rawSearchParams.sort || "date_desc",
    groupBy: rawSearchParams.groupBy || "week",
    breakdownBy: rawSearchParams.breakdownBy || "category",
    category: rawSearchParams.category || undefined,
    merchant: rawSearchParams.merchant || undefined,
    q: rawSearchParams.q || undefined,
  });

  const filters = parsed.success
    ? parsed.data
    : {
        tab: "transactions" as const,
        sort: "date_desc" as const,
        groupBy: "week" as const,
        breakdownBy: "category" as const,
      };

  const data = await getExpensesPageData(userId, filters, locale);

  return (
    <ExpensesOverview
      data={data}
      activeFilters={{
        category: filters.category,
        merchant: filters.merchant,
        q: filters.q,
      }}
    />
  );
}

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<ExpensesSearchParams>;
}) {
  const requestHeaders = await headers();
  const [session, locale, resolvedParams] = await Promise.all([
    auth.api.getSession({ headers: requestHeaders }),
    getServerLocale(),
    searchParams,
  ]);

  if (!session) {
    redirect("/account?next=/expenses");
  }

  return (
    <Suspense fallback={<ExpensesSkeleton />}>
      <ExpensesContent userId={session.user.id} rawSearchParams={resolvedParams} locale={locale} />
    </Suspense>
  );
}
