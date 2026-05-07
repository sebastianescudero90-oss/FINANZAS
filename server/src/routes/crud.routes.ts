import { Router } from "express";
import { db } from "../db.js";
import { asyncHandler, HttpError } from "../http.js";
import type { AuthedRequest } from "../types.js";
import { accountSchema, budgetSchema, categorySchema, debtSchema, savingsGoalSchema, transactionSchema } from "../validation.js";

export const crudRouter = Router();

const userId = (req: AuthedRequest) => req.user?.id ?? 0;
const routeId = (value: unknown) => Number(value);

crudRouter.get("/accounts", asyncHandler((req: AuthedRequest, res) => {
  const rows = db.prepare("SELECT id, name, type, initial_balance as initialBalance FROM accounts WHERE user_id = ? ORDER BY name").all(userId(req));
  res.json(rows);
}));

crudRouter.post("/accounts", asyncHandler((req: AuthedRequest, res) => {
  const data = accountSchema.parse(req.body);
  const result = db.prepare("INSERT INTO accounts (user_id, name, type, initial_balance) VALUES (?, ?, ?, ?)").run(userId(req), data.name, data.type, data.initialBalance);
  res.status(201).json({ id: Number(result.lastInsertRowid), ...data });
}));

crudRouter.delete("/accounts/:id", asyncHandler((req: AuthedRequest, res) => {
  db.prepare("DELETE FROM accounts WHERE id = ? AND user_id = ?").run(routeId(req.params.id), userId(req));
  res.status(204).end();
}));

crudRouter.get("/categories", asyncHandler((req: AuthedRequest, res) => {
  const rows = db.prepare("SELECT id, name, type, color, parent_id as parentId FROM categories WHERE user_id = ? ORDER BY type, name").all(userId(req));
  res.json(rows);
}));

crudRouter.post("/categories", asyncHandler((req: AuthedRequest, res) => {
  const data = categorySchema.parse(req.body);
  const result = db.prepare("INSERT INTO categories (user_id, name, type, color, parent_id) VALUES (?, ?, ?, ?, ?)").run(userId(req), data.name, data.type, data.color, data.parentId ?? null);
  res.status(201).json({ id: Number(result.lastInsertRowid), ...data });
}));

crudRouter.put("/categories/:id", asyncHandler((req: AuthedRequest, res) => {
  const data = categorySchema.parse(req.body);
  const result = db.prepare("UPDATE categories SET name = ?, type = ?, color = ?, parent_id = ? WHERE id = ? AND user_id = ?").run(data.name, data.type, data.color, data.parentId ?? null, routeId(req.params.id), userId(req));
  if (!result.changes) throw new HttpError(404, "Categoria no encontrada");
  res.json({ id: routeId(req.params.id), ...data });
}));

crudRouter.delete("/categories/:id", asyncHandler((req: AuthedRequest, res) => {
  db.prepare("DELETE FROM categories WHERE id = ? AND user_id = ?").run(routeId(req.params.id), userId(req));
  res.status(204).end();
}));

crudRouter.get("/transactions", asyncHandler((req: AuthedRequest, res) => {
  const rows = db.prepare(`
    SELECT t.id, t.type, t.amount, t.occurred_at as occurredAt, t.description, t.payment_method as paymentMethod,
      t.is_recurring as isRecurring, c.name as categoryName, c.color as categoryColor, a.name as accountName,
      t.category_id as categoryId, t.account_id as accountId
    FROM transactions t
    LEFT JOIN categories c ON c.id = t.category_id
    LEFT JOIN accounts a ON a.id = t.account_id
    WHERE t.user_id = ?
    ORDER BY t.occurred_at DESC, t.id DESC
    LIMIT 300
  `).all(userId(req));
  res.json(rows);
}));

crudRouter.post("/transactions", asyncHandler((req: AuthedRequest, res) => {
  const data = transactionSchema.parse(req.body);
  const result = db.prepare(`
    INSERT INTO transactions (user_id, account_id, category_id, type, amount, occurred_at, description, payment_method, is_recurring)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(userId(req), data.accountId ?? null, data.categoryId ?? null, data.type, data.amount, data.occurredAt, data.description, data.paymentMethod, data.isRecurring ? 1 : 0);
  res.status(201).json({ id: Number(result.lastInsertRowid), ...data });
}));

crudRouter.put("/transactions/:id", asyncHandler((req: AuthedRequest, res) => {
  const data = transactionSchema.parse(req.body);
  const result = db.prepare(`
    UPDATE transactions
    SET account_id = ?, category_id = ?, type = ?, amount = ?, occurred_at = ?, description = ?, payment_method = ?, is_recurring = ?
    WHERE id = ? AND user_id = ?
  `).run(data.accountId ?? null, data.categoryId ?? null, data.type, data.amount, data.occurredAt, data.description, data.paymentMethod, data.isRecurring ? 1 : 0, routeId(req.params.id), userId(req));
  if (!result.changes) throw new HttpError(404, "Transaccion no encontrada");
  res.json({ id: routeId(req.params.id), ...data });
}));

crudRouter.delete("/transactions/:id", asyncHandler((req: AuthedRequest, res) => {
  db.prepare("DELETE FROM transactions WHERE id = ? AND user_id = ?").run(routeId(req.params.id), userId(req));
  res.status(204).end();
}));

crudRouter.get("/budgets", asyncHandler((req: AuthedRequest, res) => {
  const rows = db.prepare(`
    SELECT b.id, b.month, b.amount, b.category_id as categoryId, c.name as categoryName, c.color as categoryColor
    FROM budgets b JOIN categories c ON c.id = b.category_id
    WHERE b.user_id = ?
    ORDER BY b.month DESC, c.name
  `).all(userId(req));
  res.json(rows);
}));

crudRouter.post("/budgets", asyncHandler((req: AuthedRequest, res) => {
  const data = budgetSchema.parse(req.body);
  const result = db.prepare(`
    INSERT INTO budgets (user_id, category_id, month, amount) VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id, category_id, month) DO UPDATE SET amount = excluded.amount
  `).run(userId(req), data.categoryId, data.month, data.amount);
  res.status(201).json({ id: Number(result.lastInsertRowid), ...data });
}));

crudRouter.delete("/budgets/:id", asyncHandler((req: AuthedRequest, res) => {
  db.prepare("DELETE FROM budgets WHERE id = ? AND user_id = ?").run(routeId(req.params.id), userId(req));
  res.status(204).end();
}));

crudRouter.get("/savings-goals", asyncHandler((req: AuthedRequest, res) => {
  const rows = db.prepare("SELECT id, name, target_amount as targetAmount, current_amount as currentAmount, target_date as targetDate FROM savings_goals WHERE user_id = ? ORDER BY target_date").all(userId(req));
  res.json(rows);
}));

crudRouter.post("/savings-goals", asyncHandler((req: AuthedRequest, res) => {
  const data = savingsGoalSchema.parse(req.body);
  const result = db.prepare("INSERT INTO savings_goals (user_id, name, target_amount, current_amount, target_date) VALUES (?, ?, ?, ?, ?)").run(userId(req), data.name, data.targetAmount, data.currentAmount, data.targetDate);
  res.status(201).json({ id: Number(result.lastInsertRowid), ...data });
}));

crudRouter.delete("/savings-goals/:id", asyncHandler((req: AuthedRequest, res) => {
  db.prepare("DELETE FROM savings_goals WHERE id = ? AND user_id = ?").run(routeId(req.params.id), userId(req));
  res.status(204).end();
}));

crudRouter.get("/debts", asyncHandler((req: AuthedRequest, res) => {
  const rows = db.prepare("SELECT id, name, balance, interest_rate as interestRate, monthly_payment as monthlyPayment, due_day as dueDay FROM debts WHERE user_id = ? ORDER BY due_day").all(userId(req));
  res.json(rows);
}));

crudRouter.post("/debts", asyncHandler((req: AuthedRequest, res) => {
  const data = debtSchema.parse(req.body);
  const result = db.prepare("INSERT INTO debts (user_id, name, balance, interest_rate, monthly_payment, due_day) VALUES (?, ?, ?, ?, ?, ?)").run(userId(req), data.name, data.balance, data.interestRate, data.monthlyPayment, data.dueDay);
  res.status(201).json({ id: Number(result.lastInsertRowid), ...data });
}));

crudRouter.delete("/debts/:id", asyncHandler((req: AuthedRequest, res) => {
  db.prepare("DELETE FROM debts WHERE id = ? AND user_id = ?").run(routeId(req.params.id), userId(req));
  res.status(204).end();
}));
