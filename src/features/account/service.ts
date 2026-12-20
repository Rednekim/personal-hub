import {
  type DeleteAccountInput,
  deleteAccountInputSchema,
  type UserDataExport,
  userDataExportSchema,
} from "./schemas";

export interface StoredUserRecord {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  defaultCurrency?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface StoredAccountRecord {
  providerId: string;
  accountId: string;
  createdAt: Date;
  accessToken?: string | null;
  refreshToken?: string | null;
  idToken?: string | null;
  password?: string | null;
}

export interface StoredSessionRecord {
  id: string;
  createdAt: Date;
  expiresAt: Date;
  userAgent: string | null;
  token?: string;
}

export interface StoredExpenseExportRecord {
  id: string;
  occurredDate: string;
  merchant: string;
  description: string;
  category: string;
  amountCents: number;
  currency: string;
  convertedAmountCents?: number | null;
  convertedCurrency?: string | null;
  fxRate?: string | null;
  fxRateDate?: string | null;
  createdAt: Date;
}

export interface StoredReminderExportRecord {
  id: string;
  title: string;
  notes: string;
  kind: string;
  dueAt: Date;
  status: string;
  notifyEmail: boolean;
  notifyPush: boolean;
  createdAt: Date;
}

export interface StoredNotificationLogExportRecord {
  id: string;
  channel: string;
  mode: string;
  status: string;
  subject: string;
  createdAt: Date;
}

export interface AccountExportDependencies {
  findUserById: (userId: string) => Promise<StoredUserRecord | null>;
  findAccountsByUserId: (userId: string) => Promise<StoredAccountRecord[]>;
  findSessionsByUserId: (userId: string) => Promise<StoredSessionRecord[]>;
  findExpensesByUserId?: (userId: string) => Promise<StoredExpenseExportRecord[]>;
  findRemindersByUserId?: (userId: string) => Promise<StoredReminderExportRecord[]>;
  findNotificationLogsByUserId?: (userId: string) => Promise<StoredNotificationLogExportRecord[]>;
  logAudit: (event: string, context: Record<string, unknown>) => void;
}

export interface DeleteAccountDependencies {
  performDelete: (userId: string) => Promise<void>;
  logAudit: (event: string, context: Record<string, unknown>) => void;
}

export class AccountError extends Error {
  readonly code: "UNAUTHORIZED" | "NOT_FOUND" | "INVALID_CONFIRMATION";

  constructor(code: AccountError["code"], message: string) {
    super(message);
    this.name = "AccountError";
    this.code = code;
  }
}

/** Builds a GDPR / nDSG JSON export while explicitly stripping credentials and session tokens. */
export async function buildUserDataExport(
  deps: AccountExportDependencies,
  userId: string | null | undefined,
): Promise<UserDataExport> {
  if (!userId) {
    throw new AccountError("UNAUTHORIZED", "Authentication is required to export user data.");
  }

  const [userRecord, accountRecords, sessionRecords, expenseRecords, reminderRecords, logRecords] =
    await Promise.all([
      deps.findUserById(userId),
      deps.findAccountsByUserId(userId),
      deps.findSessionsByUserId(userId),
      deps.findExpensesByUserId ? deps.findExpensesByUserId(userId) : Promise.resolve([]),
      deps.findRemindersByUserId ? deps.findRemindersByUserId(userId) : Promise.resolve([]),
      deps.findNotificationLogsByUserId
        ? deps.findNotificationLogsByUserId(userId)
        : Promise.resolve([]),
    ]);

  if (!userRecord) {
    throw new AccountError("NOT_FOUND", "User account could not be found.");
  }

  const payload = userDataExportSchema.parse({
    exportedAt: new Date().toISOString(),
    user: {
      id: userRecord.id,
      name: userRecord.name,
      email: userRecord.email,
      emailVerified: userRecord.emailVerified,
      image: userRecord.image,
      defaultCurrency: userRecord.defaultCurrency ?? "EUR",
      createdAt: userRecord.createdAt.toISOString(),
      updatedAt: userRecord.updatedAt.toISOString(),
    },
    linkedProviders: accountRecords.map((item) => ({
      providerId: item.providerId,
      accountId: item.accountId,
      createdAt: item.createdAt.toISOString(),
    })),
    sessions: sessionRecords.map((item) => ({
      id: item.id,
      createdAt: item.createdAt.toISOString(),
      expiresAt: item.expiresAt.toISOString(),
      userAgent: item.userAgent,
    })),
    expenses: expenseRecords.map((item) => ({
      id: item.id,
      occurredDate: item.occurredDate,
      merchant: item.merchant,
      description: item.description,
      category: item.category,
      amountCents: item.amountCents,
      currency: item.currency,
      convertedAmountCents: item.convertedAmountCents ?? null,
      convertedCurrency: item.convertedCurrency ?? null,
      fxRate: item.fxRate ?? null,
      fxRateDate: item.fxRateDate ?? null,
      createdAt: item.createdAt.toISOString(),
    })),
    reminders: reminderRecords.map((item) => ({
      id: item.id,
      title: item.title,
      notes: item.notes,
      kind: item.kind,
      dueAt: item.dueAt.toISOString(),
      status: item.status,
      notifyEmail: item.notifyEmail,
      notifyPush: item.notifyPush,
      createdAt: item.createdAt.toISOString(),
    })),
    notificationLogs: logRecords.map((item) => ({
      id: item.id,
      channel: item.channel,
      mode: item.mode,
      status: item.status,
      subject: item.subject,
      createdAt: item.createdAt.toISOString(),
    })),
  });

  deps.logAudit("account.data_exported", { userId });
  return payload;
}

/** Validates explicit confirmation and permanently deletes the authenticated user's account. */
export async function deleteUserAccount(
  deps: DeleteAccountDependencies,
  userId: string | null | undefined,
  input: DeleteAccountInput | Record<string, unknown>,
): Promise<{ deleted: true }> {
  if (!userId) {
    throw new AccountError("UNAUTHORIZED", "Authentication is required to delete an account.");
  }

  const parsed = deleteAccountInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new AccountError("INVALID_CONFIRMATION", 'Confirmation must equal "DELETE".');
  }

  await deps.performDelete(userId);
  deps.logAudit("account.deleted", { userId });

  return { deleted: true };
}
