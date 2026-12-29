import { eq } from "drizzle-orm";

import { db } from "@/server/db";
import { account } from "@/server/db/schema";

/** Returns the sign-in providers linked to a user, such as `credential` or `google`. */
export async function getSignInProviders(userId: string): Promise<string[]> {
  const rows = await db
    .select({ providerId: account.providerId })
    .from(account)
    .where(eq(account.userId, userId));
  return rows.map((row) => row.providerId);
}
