import { addMonths, format, startOfMonth } from "date-fns";
import { Router } from "express";
import { db } from "../db.js";
import { asyncHandler } from "../http.js";
import type { AuthedRequest } from "../types.js";

export const analyticsRouter = Router();

const monthKey = (date = new Date()) => format(date, "yyyy-MM");
const money = (value: unknown) => Number(value ?? 0);

analyticsRouter.get("/dashboard", asyncHandler((req: AuthedRequest, res) => {
  const uid = req.user?.id ?? 0;
  const month = String(req.query.month ?? monthKey());
  const monthLike = `${month}-%`;

  const totals = db.prepare(`
    SELECT
      SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END) as income,
      SUM(CASE WHEN type IN ('expense', 'debt_payment') THEN amount ELSE 0 END) as expenses,
      SUM(CASE WHEN type = 'saving' THEN amount ELSE 0 END) as savings
    FROM transactions
    WHERE user_id = ? AND occurred_at LIKE ?
  `).get(uid, monthLike) as { income: number; expenses: number; savings: number };

  const categorySpend = db.prepare(`
    SELECT c.name, c.color, SUM(t.amount) as total
    FROM transactions t
    JOIN categories c ON c.id = t.category_id
    WHERE t.user_id = ? AND t.occurred_at LIKE ? AND t.type IN ('expense', 'debt_payment', 'saving')
    GROUP BY c.id
    ORDER BY total DESC
    LIMIT 8
  `).all(uid, monthLike);

  const budgetVsActual = db.prepare(`
    SELECT b.id, b.amount as budget, c.name as category, c.color,
      COALESCE(SUM(t.amount), 0) as actual
    FROM budgets b
    JOIN categories c ON c.id = b.category_id
    LEFT JOIN transactions t ON t.category_id = b.category_id AND t.user_id = b.user_id AND t.occurred_at LIKE ? AND t.type IN ('expense', 'debt_payment', 'saving')
    WHERE b.user_id = ? AND b.month = ?
    GROUP BY b.id, c.id
    ORDER BY actual DESC
  `).all(monthLike, uid, month);

  const goals = db.prepare("SELECT id, name, target_amount as targetAmount, current_amount as currentAmount, target_date as targetDate FROM savings_goals WHERE user_id = ? ORDER BY target_date LIMIT 4").all(uid);
  const debts = db.prepare("SELECT id, name, balance, monthly_payment as monthlyPayment, due_day as dueDay FROM debts WHERE user_id = ? ORDER BY due_day").all(uid);
  const trends = db.prepare(`
    SELECT substr(occurred_at, 1, 7) as month,
      SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END) as income,
      SUM(CASE WHEN type IN ('expense', 'debt_payment', 'saving') THEN amount ELSE 0 END) as outflow
    FROM transactions
    WHERE user_id = ?
    GROUP BY substr(occurred_at, 1, 7)
    ORDER BY month
    LIMIT 12
  `).all(uid);

  const income = money(totals?.income);
  const expenses = money(totals?.expenses);
  const savings = money(totals?.savings);
  const netSavings = income - expenses - savings;
  const savingsRate = income > 0 ? ((income - expenses) / income) * 100 : 0;
  const debtCommitments = (debts as Array<{ monthlyPayment: number }>).reduce((sum, debt) => sum + money(debt.monthlyPayment), 0);

  const insights = buildInsights({
    savingsRate,
    budgetVsActual: budgetVsActual as Array<{ category: string; budget: number; actual: number }>,
    categorySpend: categorySpend as Array<{ name: string; total: number }>,
    debts: debts as Array<{ name: string; dueDay: number }>
  });

  res.json({
    month,
    kpis: {
      income,
      expenses,
      savings,
      netSavings,
      savingsRate,
      availableBalance: income - expenses - savings,
      debtCommitments
    },
    categorySpend,
    budgetVsActual,
    goals,
    debts,
    trends,
    insights
  });
}));

analyticsRouter.get("/forecast", asyncHandler((req: AuthedRequest, res) => {
  const uid = req.user?.id ?? 0;
  const start = startOfMonth(new Date());
  const recurring = db.prepare(`
    SELECT type, SUM(amount) as total
    FROM transactions
    WHERE user_id = ? AND is_recurring = 1
    GROUP BY type
  `).all(uid) as Array<{ type: string; total: number }>;
  const debtTotal = db.prepare("SELECT SUM(monthly_payment) as total FROM debts WHERE user_id = ?").get(uid) as { total: number };
  const initialBalance = db.prepare("SELECT SUM(initial_balance) as total FROM accounts WHERE user_id = ?").get(uid) as { total: number };

  const income = money(recurring.find((row) => row.type === "income")?.total);
  const fixedOutflow = recurring
    .filter((row) => ["expense", "saving"].includes(row.type))
    .reduce((sum, row) => sum + money(row.total), 0);
  const debtPayments = money(debtTotal?.total);

  let projectedBalance = money(initialBalance?.total);
  const months = Array.from({ length: 6 }, (_, index) => {
    const label = monthKey(addMonths(start, index));
    projectedBalance += income - fixedOutflow - debtPayments;
    return {
      month: label,
      income,
      fixedOutflow,
      debtPayments,
      projectedBalance
    };
  });

  res.json(months);
}));

function buildInsights(input: {
  savingsRate: number;
  budgetVsActual: Array<{ category: string; budget: number; actual: number }>;
  categorySpend: Array<{ name: string; total: number }>;
  debts: Array<{ name: string; dueDay: number }>;
}) {
  const insights: Array<{ type: "warning" | "info" | "success"; title: string; detail: string }> = [];

  for (const row of input.budgetVsActual) {
    if (row.budget > 0 && row.actual > row.budget) {
      insights.push({ type: "warning", title: "Sobrepresupuesto", detail: `${row.category} supera el presupuesto mensual.` });
    }
  }

  const topSpend = input.categorySpend[0];
  if (topSpend && money(topSpend.total) > 0) {
    insights.push({ type: "info", title: "Categoria dominante", detail: `${topSpend.name} concentra el mayor gasto del mes.` });
  }

  if (input.savingsRate < 10) {
    insights.push({ type: "warning", title: "Baja tasa de ahorro", detail: "Tu ahorro neto esta por debajo del 10% de ingresos." });
  } else {
    insights.push({ type: "success", title: "Ahorro saludable", detail: "La tasa de ahorro del mes va en buen camino." });
  }

  const today = new Date().getDate();
  const upcomingDebt = input.debts.find((debt) => debt.dueDay >= today && debt.dueDay - today <= 7);
  if (upcomingDebt) {
    insights.push({ type: "warning", title: "Pago proximo", detail: `${upcomingDebt.name} vence en los proximos 7 dias.` });
  }

  return insights.slice(0, 5);
}
