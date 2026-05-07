import { z } from "zod";
export const transactionType = z.enum(["income", "expense", "transfer", "debt_payment", "saving"]);
export const registerSchema = z.object({
    name: z.string().min(2),
    email: z.string().email(),
    password: z.string().min(8),
    currency: z.string().min(3).max(3).default("COP")
});
export const loginSchema = z.object({
    email: z.string().email(),
    password: z.string().min(1)
});
export const transactionSchema = z.object({
    accountId: z.number().int().positive().nullable().optional(),
    categoryId: z.number().int().positive().nullable().optional(),
    type: transactionType,
    amount: z.number().positive(),
    occurredAt: z.string().min(10),
    description: z.string().max(180).default(""),
    paymentMethod: z.string().max(60).default("other"),
    isRecurring: z.boolean().default(false)
});
export const accountSchema = z.object({
    name: z.string().min(2).max(80),
    type: z.string().min(2).max(40),
    initialBalance: z.number().default(0)
});
export const categorySchema = z.object({
    name: z.string().min(2).max(80),
    type: transactionType,
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    parentId: z.number().int().positive().nullable().optional()
});
export const budgetSchema = z.object({
    categoryId: z.number().int().positive(),
    month: z.string().regex(/^\d{4}-\d{2}$/),
    amount: z.number().nonnegative()
});
export const savingsGoalSchema = z.object({
    name: z.string().min(2).max(100),
    targetAmount: z.number().positive(),
    currentAmount: z.number().nonnegative().default(0),
    targetDate: z.string().min(10)
});
export const debtSchema = z.object({
    name: z.string().min(2).max(100),
    balance: z.number().nonnegative(),
    interestRate: z.number().nonnegative().default(0),
    monthlyPayment: z.number().nonnegative(),
    dueDay: z.number().int().min(1).max(31)
});
