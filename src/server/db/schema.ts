import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import type {
  AlertOffsetUnit,
  ExpenseCategory,
  NotificationChannel,
  NotificationStatus,
  ReminderKind,
  ReminderStatus,
  StatementFileType,
} from "@/lib/stored-values";

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  defaultCurrency: text("default_currency").notNull().default("EUR"),
  twoFactorEnabled: boolean("two_factor_enabled").notNull().default(false),
  role: text("role").default("user"),
  banned: boolean("banned").default(false),
  banReason: text("ban_reason"),
  banExpires: timestamp("ban_expires"),
  // Saved with a reminder, so its emails use the owner's local time and language.
  timeZone: text("time_zone"),
  locale: text("locale"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    impersonatedBy: text("impersonated_by"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [index("session_user_id_idx").on(table.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("account_user_id_idx").on(table.userId),
    index("account_provider_account_idx").on(table.providerId, table.accountId),
  ],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
);

export const twoFactor = pgTable(
  "two_factor",
  {
    id: text("id").primaryKey(),
    secret: text("secret").notNull(),
    backupCodes: text("backup_codes").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    verified: boolean("verified").notNull().default(true),
    failedVerificationCount: integer("failed_verification_count").notNull().default(0),
    lockedUntil: timestamp("locked_until"),
  },
  (table) => [
    index("two_factor_secret_idx").on(table.secret),
    index("two_factor_user_id_idx").on(table.userId),
  ],
);

export const expenseImport = pgTable(
  "expense_import",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    filename: text("filename").notNull(),
    fileType: text("file_type").$type<StatementFileType>().notNull(),
    totalRows: integer("total_rows").notNull(),
    insertedRows: integer("inserted_rows").notNull(),
    duplicateRows: integer("duplicate_rows").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [index("expense_import_user_created_idx").on(table.userId, table.createdAt)],
);

export const expense = pgTable(
  "expense",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    importId: text("import_id").references(() => expenseImport.id, { onDelete: "set null" }),
    occurredDate: text("occurred_date").notNull(),
    monthKey: text("month_key").notNull(),
    merchant: text("merchant").notNull(),
    description: text("description").notNull(),
    category: text("category").$type<ExpenseCategory>().notNull(),
    amountCents: integer("amount_cents").notNull(),
    currency: text("currency").notNull().default("EUR"),
    convertedAmountCents: integer("converted_amount_cents"),
    convertedCurrency: text("converted_currency"),
    fxRate: text("fx_rate"),
    fxRateDate: text("fx_rate_date"),
    dedupeHash: text("dedupe_hash").notNull(),
    sourceLine: text("source_line"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("expense_user_dedupe_uidx").on(table.userId, table.dedupeHash),
    index("expense_user_date_idx").on(table.userId, table.occurredDate),
    index("expense_user_month_idx").on(table.userId, table.monthKey),
    index("expense_import_id_idx").on(table.importId),
  ],
);

export const reminder = pgTable(
  "reminder",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    notes: text("notes").notNull().default(""),
    kind: text("kind").$type<ReminderKind>().notNull(),
    dueAt: timestamp("due_at").notNull(),
    status: text("status").$type<ReminderStatus>().notNull().default("active"),
    notifyEmail: boolean("notify_email").notNull().default(true),
    notifyPush: boolean("notify_push").notNull().default(true),
    completedAt: timestamp("completed_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("reminder_user_due_idx").on(table.userId, table.dueAt),
    index("reminder_user_active_due_idx")
      .on(table.userId, table.dueAt)
      .where(sql`${table.status} = 'active'`),
  ],
);

export const reminderAlert = pgTable(
  "reminder_alert",
  {
    id: text("id").primaryKey(),
    reminderId: text("reminder_id")
      .notNull()
      .references(() => reminder.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    offsetValue: integer("offset_value").notNull(),
    offsetUnit: text("offset_unit").$type<AlertOffsetUnit>().notNull(),
    label: text("label").notNull(),
    triggerAt: timestamp("trigger_at").notNull(),
    sentAt: timestamp("sent_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("reminder_alert_due_idx").on(table.sentAt, table.triggerAt),
    index("reminder_alert_user_trigger_idx").on(table.userId, table.triggerAt),
    index("reminder_alert_reminder_id_idx").on(table.reminderId),
  ],
);

export const reminderAttachment = pgTable(
  "reminder_attachment",
  {
    id: text("id").primaryKey(),
    reminderId: text("reminder_id")
      .notNull()
      .references(() => reminder.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    storageKey: text("storage_key").notNull(),
    filename: text("filename").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("reminder_attachment_reminder_idx").on(table.reminderId),
    index("reminder_attachment_user_created_idx").on(table.userId, table.createdAt),
  ],
);

export const pushSubscription = pgTable(
  "push_subscription",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [uniqueIndex("push_subscription_user_endpoint_uidx").on(table.userId, table.endpoint)],
);

export const notificationLog = pgTable(
  "notification_log",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    reminderId: text("reminder_id").references(() => reminder.id, { onDelete: "set null" }),
    alertId: text("alert_id").references(() => reminderAlert.id, { onDelete: "set null" }),
    channel: text("channel").$type<NotificationChannel>().notNull(),
    mode: text("mode").notNull(),
    status: text("status").$type<NotificationStatus>().notNull(),
    recipient: text("recipient").notNull(),
    subject: text("subject").notNull(),
    bodyPreview: text("body_preview").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("notification_log_user_created_idx").on(table.userId, table.createdAt),
    index("notification_log_reminder_id_idx").on(table.reminderId),
    index("notification_log_alert_id_idx").on(table.alertId),
  ],
);

/** Unused since the rate cache was removed. A later migration drops it. */
export const exchangeRate = pgTable(
  "exchange_rate",
  {
    id: text("id").primaryKey(),
    rateDate: text("rate_date").notNull(),
    effectiveDate: text("effective_date").notNull(),
    baseCurrency: text("base_currency").notNull(),
    quoteCurrency: text("quote_currency").notNull(),
    rate: text("rate").notNull(),
    fetchedAt: timestamp("fetched_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("exchange_rate_date_pair_uidx").on(
      table.rateDate,
      table.baseCurrency,
      table.quoteCurrency,
    ),
    index("exchange_rate_pair_date_idx").on(
      table.baseCurrency,
      table.quoteCurrency,
      table.rateDate,
    ),
  ],
);
