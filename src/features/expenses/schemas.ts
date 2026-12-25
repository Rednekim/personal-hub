import { z } from "zod";

export const EXPENSE_CATEGORIES = [
  "Groceries",
  "Housing",
  "Transport",
  "Dining",
  "Utilities",
  "Health",
  "Subscriptions",
  "Shopping",
  "Travel",
  "Other",
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const expenseCategorySchema = z.enum(EXPENSE_CATEGORIES);

export const parsedExpenseRowSchema = z.object({
  occurredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  monthKey: z.string().regex(/^\d{4}-\d{2}$/),
  merchant: z.string().min(1).max(160),
  description: z.string().min(1).max(300),
  category: expenseCategorySchema,
  amountCents: z.number().int().positive(),
  currency: z.string().length(3),
  sourceLine: z.string().max(500).optional(),
});

export type ParsedExpenseRow = z.infer<typeof parsedExpenseRowSchema>;

export const expenseGroupBySchema = z.enum(["week", "month"]);
export const expenseBreakdownBySchema = z.enum(["category", "merchant"]);
export const expenseTabSchema = z.enum(["transactions", "analytics"]);
export const expenseSortSchema = z.enum(["date_desc", "date_asc", "amount_desc", "amount_asc"]);

export type ExpenseGroupBy = z.infer<typeof expenseGroupBySchema>;
export type ExpenseBreakdownBy = z.infer<typeof expenseBreakdownBySchema>;
export type ExpenseTab = z.infer<typeof expenseTabSchema>;
export type ExpenseSort = z.infer<typeof expenseSortSchema>;

export const expenseFilterSchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .optional(),
  tab: expenseTabSchema.default("transactions"),
  sort: expenseSortSchema.default("date_desc"),
  groupBy: expenseGroupBySchema.default("week"),
  breakdownBy: expenseBreakdownBySchema.default("category"),
  category: z.string().optional(),
  merchant: z.string().optional(),
  q: z.string().optional(),
});

export type ExpenseFilters = z.infer<typeof expenseFilterSchema>;

export const deleteExpenseSchema = z.object({
  id: z.string().min(1),
});

function isValidIsoCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

export const createManualExpenseSchema = z.object({
  occurredDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date (YYYY-MM-DD).")
    .refine(isValidIsoCalendarDate, "Enter a valid calendar date."),
  merchant: z
    .string()
    .trim()
    .min(1, "Enter a merchant name.")
    .max(160, "Merchant name must be 160 characters or fewer."),
  description: z
    .string()
    .trim()
    .max(300, "Description must be 300 characters or fewer.")
    .optional(),
  category: expenseCategorySchema,
  amount: z.union([
    z.number().positive("Enter a valid positive amount."),
    z.string().trim().min(1, "Enter an amount."),
  ]),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, "Select a 3-letter currency code."),
});

export type CreateManualExpenseInput = z.infer<typeof createManualExpenseSchema>;

export const updateExpenseSchema = createManualExpenseSchema.extend({
  id: z.string().min(1),
});

export type UpdateExpenseInput = z.infer<typeof updateExpenseSchema>;
