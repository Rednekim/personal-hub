import { redirect } from "next/navigation";

import { getServerSession } from "@/server/auth";

/**
 * Redirects signed-out visits above the loading boundary, so they get a 307. A redirect in the
 * page alone would answer 200 with the skeleton.
 */
export default async function ExpensesLayout({ children }: { children: React.ReactNode }) {
  if (!(await getServerSession())) {
    redirect("/account?next=/expenses");
  }

  return children;
}
