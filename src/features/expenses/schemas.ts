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

export type ExpenseGroupBy = z.infer<typeof expenseGroupBySchema>;
export type ExpenseBreakdownBy = z.infer<typeof expenseBreakdownBySchema>;

export const expenseFilterSchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .optional(),
  groupBy: expenseGroupBySchema.default("week"),
  breakdownBy: expenseBreakdownBySchema.default("category"),
  category: z.string().optional(),
  merchant: z.string().optional(),
  q: z.string().optional(),
});

export type ExpenseFilters = z.infer<typeof expenseFilterSchema>;

export const updateExpenseCategorySchema = z.object({
  id: z.string().min(1),
  category: expenseCategorySchema,
});

export const deleteExpenseSchema = z.object({
  id: z.string().min(1),
});
