import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns";
import XLSX from "xlsx";
import { db } from "./db.js";
import type { BudgetRow, DailyBalanceRow, IncomeRow, ParsedWorkbook, SheetAnalysis, TransactionRow } from "./excel.js";
import { analyzeWorkbookFromBuffer, analyzeWorkbookFromFile } from "./excel.js";

export function migrateFinance() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS years (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      value INTEGER NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS months (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      year_id INTEGER NOT NULL,
      month_number INTEGER NOT NULL,
      name TEXT NOT NULL,
      sheet_name TEXT,
      period_start_date TEXT NOT NULL,
      period_end_date TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(year_id, month_number),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (year_id) REFERENCES years(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS finance_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL UNIQUE,
      type TEXT NOT NULL CHECK(type IN ('planned_payment', 'monthly_budget', 'saving', 'debt', 'income', 'uncategorized')),
      color TEXT NOT NULL DEFAULT '#14b8a6',
      is_recurrent INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS income_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      month_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      income_date TEXT,
      expected_amount REAL,
      real_amount REAL,
      financial_month_start TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (month_id) REFERENCES months(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS planned_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      month_id INTEGER NOT NULL,
      category_name TEXT NOT NULL,
      scheduled_date TEXT,
      budget_amount REAL,
      completed INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (month_id) REFERENCES months(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS monthly_budget_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      month_id INTEGER NOT NULL,
      category_name TEXT NOT NULL,
      budget_amount REAL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (month_id) REFERENCES months(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS savings_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      month_id INTEGER NOT NULL,
      category_name TEXT NOT NULL,
      budget_amount REAL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (month_id) REFERENCES months(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS debt_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      month_id INTEGER NOT NULL,
      category_name TEXT NOT NULL,
      budget_amount REAL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (month_id) REFERENCES months(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS finance_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      month_id INTEGER NOT NULL,
      occurred_at TEXT NOT NULL,
      total_amount REAL NOT NULL,
      category_name TEXT,
      description TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (month_id) REFERENCES months(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS financial_goals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      target_amount REAL NOT NULL,
      current_amount REAL NOT NULL DEFAULT 0,
      target_date TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);
}

export function ensureLocalUser() {
  const email = "local@finanzas.app";
  const user = db.prepare("SELECT id, name, email FROM users WHERE email = ?").get(email) as { id: number; name: string; email: string } | undefined;
  if (user) return user;
  const result = db.prepare("INSERT INTO users (name, email, password_hash, currency) VALUES (?, ?, ?, ?)").run("Usuario Local", email, "local-no-password", "COP");
  return { id: Number(result.lastInsertRowid), name: "Usuario Local", email };
}

export function clearImportedFinanceData() {
  db.exec(`
    DELETE FROM finance_transactions;
    DELETE FROM income_items;
    DELETE FROM planned_payments;
    DELETE FROM monthly_budget_items;
    DELETE FROM savings_items;
    DELETE FROM debt_items;
    DELETE FROM financial_goals;
    DELETE FROM months;
    DELETE FROM years;
    DELETE FROM finance_categories;
  `);
}

export function importWorkbookFile(path: string) {
  return importParsedWorkbook(analyzeWorkbookFromFile(path));
}

export function importWorkbookBuffer(buffer: Buffer) {
  return importParsedWorkbook(analyzeWorkbookFromBuffer(buffer));
}

function importParsedWorkbook(parsed: ParsedWorkbook) {
  migrateFinance();
  const user = ensureLocalUser();
  clearImportedFinanceData();

  const insertedMonths: Array<{ id: number; sheetName: string }> = [];

  for (const sheet of parsed.monthlySheets) {
    const yearValue = Number(sheet.periodStartDate?.slice(0, 4) ?? 2026);
    const monthNumber = Number(sheet.periodStartDate?.slice(5, 7) ?? insertedMonths.length + 1);
    const yearId = upsertYear(yearValue);
    const monthId = insertMonth(user.id, yearId, monthNumber, sheet);
    insertedMonths.push({ id: monthId, sheetName: sheet.sheetName });
    importCategories(user.id, sheet);
    importIncomes(monthId, sheet.sections.incomes);
    importBudgetItems("planned_payments", monthId, sheet.sections.plannedPayments);
    importBudgetItems("monthly_budget_items", monthId, sheet.sections.monthlyBudgetItems);
    importBudgetItems("savings_items", monthId, sheet.sections.savingsItems);
    importBudgetItems("debt_items", monthId, sheet.sections.debtItems);
    importTransactions(monthId, sheet.sections.transactions);
  }

  const validation = validateImportedWorkbook(parsed);
  if (!validation.ok) {
    throw new Error(`La importacion no coincide con el Excel: ${validation.errors.join(" | ")}`);
  }

  return {
    importedMonths: insertedMonths.length,
    validation,
    sourcePath: parsed.sourcePath
  };
}

function upsertYear(value: number) {
  const existing = db.prepare("SELECT id FROM years WHERE value = ?").get(value) as { id: number } | undefined;
  if (existing) return existing.id;
  return Number(db.prepare("INSERT INTO years (value) VALUES (?)").run(value).lastInsertRowid);
}

function insertMonth(userId: number, yearId: number, monthNumber: number, sheet: SheetAnalysis) {
  return Number(
    db.prepare(`
      INSERT INTO months (user_id, year_id, month_number, name, sheet_name, period_start_date, period_end_date)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(userId, yearId, monthNumber, sheet.displayMonth, sheet.sheetName, sheet.periodStartDate, sheet.periodEndDate).lastInsertRowid
  );
}

function importCategories(userId: number, sheet: SheetAnalysis) {
  const categories = [
    ...sheet.sections.plannedPayments.map((item) => ({ name: item.name, type: "planned_payment" })),
    ...sheet.sections.monthlyBudgetItems.map((item) => ({ name: item.name, type: "monthly_budget" })),
    ...sheet.sections.savingsItems.map((item) => ({ name: item.name, type: "saving" })),
    ...sheet.sections.debtItems.map((item) => ({ name: item.name, type: "debt" })),
    ...sheet.sections.incomes.map((item) => ({ name: item.name, type: "income" })),
    ...sheet.sections.transactions.filter((item) => item.category).map((item) => ({ name: item.category!, type: "uncategorized" }))
  ];

  for (const category of categories) {
    const exists = db.prepare("SELECT id FROM finance_categories WHERE name = ?").get(category.name) as { id: number } | undefined;
    if (!exists) {
      db.prepare("INSERT INTO finance_categories (user_id, name, type, color) VALUES (?, ?, ?, ?)").run(userId, category.name, category.type, colorForType(category.type));
    }
  }
}

function colorForType(type: string) {
  switch (type) {
    case "planned_payment":
      return "#f59e0b";
    case "monthly_budget":
      return "#3b82f6";
    case "saving":
      return "#10b981";
    case "debt":
      return "#ef4444";
    case "income":
      return "#22c55e";
    default:
      return "#64748b";
  }
}

function importIncomes(monthId: number, rows: IncomeRow[]) {
  const stmt = db.prepare(`
    INSERT INTO income_items (month_id, name, income_date, expected_amount, real_amount, financial_month_start, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  rows.forEach((row, index) => stmt.run(monthId, row.name, row.date, row.expected, row.real, row.financialMonthStart, index));
}

function importBudgetItems(
  table: "planned_payments" | "monthly_budget_items" | "savings_items" | "debt_items",
  monthId: number,
  rows: BudgetRow[]
) {
  if (table === "planned_payments") {
    const stmt = db.prepare(`
      INSERT INTO planned_payments (month_id, category_name, scheduled_date, budget_amount, completed, sort_order)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    rows.forEach((row, index) => stmt.run(monthId, row.name, row.date, row.budget, row.completed ? 1 : 0, index));
    return;
  }

  const stmt = db.prepare(`
    INSERT INTO ${table} (month_id, category_name, budget_amount, sort_order)
    VALUES (?, ?, ?, ?)
  `);
  rows.forEach((row, index) => stmt.run(monthId, row.name, row.budget, index));
}

function importTransactions(monthId: number, rows: TransactionRow[]) {
  const stmt = db.prepare(`
    INSERT INTO finance_transactions (month_id, occurred_at, total_amount, category_name, description, sort_order)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  rows.forEach((row, index) => {
    if (!row.date || row.total === null) return;
    stmt.run(monthId, row.date, row.total, row.category, row.description, index);
  });
}

export function validateImportedWorkbook(parsed: ParsedWorkbook) {
  const errors: string[] = [];
  const months = getMonthList();

  for (const sheet of parsed.monthlySheets) {
    const month = months.find((item) => item.sheetName === sheet.sheetName);
    if (!month) {
      errors.push(`No se importo la hoja ${sheet.sheetName}`);
      continue;
    }
    const detail = getMonthDetail(month.id);
    const expected = sheet.formulas;

    compare(errors, `${sheet.sheetName} ingresos reales`, detail.summary.incomeReal, expected.incomeRealTotal);
    compare(errors, `${sheet.sheetName} gastos reales`, detail.summary.totalExpensesReal, expected.totalExpensesReal);
    compare(errors, `${sheet.sheetName} disponible gastar`, detail.summary.availableToSpend, expected.availableToSpend);
    compare(errors, `${sheet.sheetName} disponible presupuestar`, detail.summary.availableToBudget, expected.availableToBudget);
  }

  return { ok: errors.length === 0, errors };
}

function compare(errors: string[], label: string, actual: number, expected: number) {
  if (round(actual) !== round(expected)) {
    errors.push(`${label}: esperado ${expected}, obtenido ${actual}`);
  }
}

function round(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function getMonthList() {
  return db.prepare(`
    SELECT m.id, m.name, m.sheet_name as sheetName, m.month_number as monthNumber, m.period_start_date as periodStartDate,
      m.period_end_date as periodEndDate, y.value as year
    FROM months m
    JOIN years y ON y.id = m.year_id
    ORDER BY y.value, m.month_number
  `).all() as Array<{ id: number; name: string; sheetName: string; monthNumber: number; periodStartDate: string; periodEndDate: string; year: number }>;
}

export function getSettingsData() {
  const years = db.prepare("SELECT id, value FROM years ORDER BY value").all();
  const categories = db.prepare("SELECT id, name, type, color, is_recurrent as isRecurrent, is_active as isActive FROM finance_categories ORDER BY name").all();
  const goals = db.prepare("SELECT id, name, target_amount as targetAmount, current_amount as currentAmount, target_date as targetDate, status FROM financial_goals ORDER BY target_date").all();
  return { years, categories, goals };
}

export function createMonth(input: { year: number; monthNumber: number; name: string; periodStartDate: string; periodEndDate?: string }) {
  const user = ensureLocalUser();
  const yearId = upsertYear(input.year);
  const periodEndDate = input.periodEndDate ?? format(addDays(parseISO(input.periodStartDate), 30), "yyyy-MM-dd");
  const existing = db.prepare("SELECT id FROM months WHERE year_id = ? AND month_number = ?").get(yearId, input.monthNumber) as { id: number } | undefined;
  if (existing) throw new Error("Ese mes ya existe");
  const id = Number(
    db.prepare("INSERT INTO months (user_id, year_id, month_number, name, period_start_date, period_end_date) VALUES (?, ?, ?, ?, ?, ?)")
      .run(user.id, yearId, input.monthNumber, input.name, input.periodStartDate, periodEndDate).lastInsertRowid
  );
  return getMonthDetail(id);
}

export function updateMonth(input: { id: number; name: string; periodStartDate: string; periodEndDate: string }) {
  db.prepare(`
    UPDATE months
    SET name = ?, period_start_date = ?, period_end_date = ?
    WHERE id = ?
  `).run(input.name, input.periodStartDate, input.periodEndDate, input.id);

  db.prepare(`
    UPDATE income_items
    SET financial_month_start = ?
    WHERE month_id = ?
  `).run(input.periodStartDate, input.id);

  return getMonthDetail(input.id);
}

export function copyMonthFromSource(sourceMonthId: number, targetMonthId: number) {
  const source = getMonthDetail(sourceMonthId);
  const target = getMonthMeta(targetMonthId);
  if (!source || !target) throw new Error("Mes origen o destino no encontrado");

  deleteMonthData(targetMonthId);

  source.incomes.forEach((item, index) => {
    const shiftedDate = item.incomeDate ? shiftDate(item.incomeDate, source.periodStartDate, target.periodStartDate) : null;
    db.prepare(`
      INSERT INTO income_items (month_id, name, income_date, expected_amount, real_amount, financial_month_start, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(targetMonthId, item.name, shiftedDate, item.expectedAmount, 0, target.periodStartDate, index);
  });

  copyBudgetTable("planned_payments", sourceMonthId, targetMonthId, source.periodStartDate, target.periodStartDate, true);
  copyBudgetTable("monthly_budget_items", sourceMonthId, targetMonthId, source.periodStartDate, target.periodStartDate, false);
  copyBudgetTable("savings_items", sourceMonthId, targetMonthId, source.periodStartDate, target.periodStartDate, false);
  copyBudgetTable("debt_items", sourceMonthId, targetMonthId, source.periodStartDate, target.periodStartDate, false);

  return getMonthDetail(targetMonthId);
}

function copyBudgetTable(
  table: "planned_payments" | "monthly_budget_items" | "savings_items" | "debt_items",
  sourceMonthId: number,
  targetMonthId: number,
  sourceStartDate: string,
  targetStartDate: string,
  withDate: boolean
) {
  const rows = db.prepare(`SELECT * FROM ${table} WHERE month_id = ? ORDER BY sort_order`).all(sourceMonthId) as Array<Record<string, unknown>>;
  rows.forEach((row, index) => {
    if (table === "planned_payments") {
      const date = row.scheduled_date ? shiftDate(String(row.scheduled_date), sourceStartDate, targetStartDate) : null;
      db.prepare(`
        INSERT INTO planned_payments (month_id, category_name, scheduled_date, budget_amount, completed, sort_order)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(targetMonthId, String(row.category_name ?? ""), withDate ? date : null, Number(row.budget_amount ?? 0), 0, index);
    } else {
      db.prepare(`INSERT INTO ${table} (month_id, category_name, budget_amount, sort_order) VALUES (?, ?, ?, ?)`)
        .run(targetMonthId, String(row.category_name ?? ""), Number(row.budget_amount ?? 0), index);
    }
  });
}

function shiftDate(value: string, sourceStartDate: string, targetStartDate: string) {
  const offset = differenceInCalendarDays(parseISO(value), parseISO(sourceStartDate));
  return format(addDays(parseISO(targetStartDate), offset), "yyyy-MM-dd");
}

function deleteMonthData(monthId: number) {
  db.prepare("DELETE FROM finance_transactions WHERE month_id = ?").run(monthId);
  db.prepare("DELETE FROM income_items WHERE month_id = ?").run(monthId);
  db.prepare("DELETE FROM planned_payments WHERE month_id = ?").run(monthId);
  db.prepare("DELETE FROM monthly_budget_items WHERE month_id = ?").run(monthId);
  db.prepare("DELETE FROM savings_items WHERE month_id = ?").run(monthId);
  db.prepare("DELETE FROM debt_items WHERE month_id = ?").run(monthId);
}

export function deleteMonth(monthId: number) {
  deleteMonthData(monthId);
  db.prepare("DELETE FROM months WHERE id = ?").run(monthId);
}

function getMonthMeta(monthId: number) {
  return db.prepare(`
    SELECT m.id, m.name, m.period_start_date as periodStartDate, m.period_end_date as periodEndDate, y.value as year, m.month_number as monthNumber
    FROM months m JOIN years y ON y.id = m.year_id WHERE m.id = ?
  `).get(monthId) as { id: number; name: string; periodStartDate: string; periodEndDate: string; year: number; monthNumber: number } | undefined;
}

export function getMonthDetail(monthId: number) {
  const meta = getMonthMeta(monthId);
  if (!meta) throw new Error("Mes no encontrado");

  const incomes = db.prepare(`
    SELECT id, name, income_date as incomeDate, expected_amount as expectedAmount, real_amount as realAmount, financial_month_start as financialMonthStart
    FROM income_items WHERE month_id = ? ORDER BY sort_order
  `).all(monthId) as Array<{ id: number; name: string; incomeDate: string | null; expectedAmount: number; realAmount: number; financialMonthStart: string | null }>;

  const plannedPayments = getBudgetItems(monthId, "planned_payments", true);
  const monthlyBudgetItems = getBudgetItems(monthId, "monthly_budget_items");
  const savingsItems = getBudgetItems(monthId, "savings_items");
  const debtItems = getBudgetItems(monthId, "debt_items");

  const transactions = db.prepare(`
    SELECT id, occurred_at as occurredAt, total_amount as totalAmount, category_name as categoryName, description
    FROM finance_transactions WHERE month_id = ? ORDER BY occurred_at, sort_order
  `).all(monthId) as Array<{ id: number; occurredAt: string; totalAmount: number; categoryName: string | null; description: string | null }>;

  const actualByCategory = new Map<string, number>();
  for (const tx of transactions) {
    const key = tx.categoryName ?? "";
    actualByCategory.set(key, (actualByCategory.get(key) ?? 0) + tx.totalAmount);
  }

  const addActual = (rows: Array<{ categoryName: string; budgetAmount: number; scheduledDate?: string | null; completed?: number }>) =>
    rows.map((row) => ({
      ...row,
      actualAmount: actualByCategory.get(row.categoryName) ?? 0,
      difference: (row.budgetAmount ?? 0) - (actualByCategory.get(row.categoryName) ?? 0)
    }));

  const payments = addActual(plannedPayments);
  const budgets = addActual(monthlyBudgetItems);
  const savings = addActual(savingsItems);
  const debts = addActual(debtItems);

  const incomeExpected = incomes.reduce((sum, row) => sum + (row.expectedAmount ?? 0), 0);
  const incomeReal = incomes.reduce((sum, row) => sum + (row.realAmount ?? 0), 0);
  const plannedTotal = sumBudget(payments) + sumBudget(budgets) + sumBudget(savings) + sumBudget(debts);
  const actualTotal = transactions.reduce((sum, tx) => sum + tx.totalAmount, 0);
  const dailyBalance = buildDailyBalance(meta.periodStartDate, incomes, transactions);
  const topCategories = Array.from(actualByCategory.entries())
    .filter(([name]) => Boolean(name))
    .map(([name, total]) => ({ name, total, percentage: actualTotal > 0 ? (total / actualTotal) * 100 : 0 }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 10);
  const overspent = [...payments, ...budgets, ...savings, ...debts].filter((item) => item.actualAmount > item.budgetAmount);
  const pendingIncome = incomes.filter((item) => !item.realAmount || item.realAmount === 0);
  const pendingDebts = debts.filter((item) => item.actualAmount < item.budgetAmount);
  const upcomingPayments = payments.filter((item) => item.scheduledDate).sort((a, b) => String(a.scheduledDate).localeCompare(String(b.scheduledDate))).slice(0, 8);

  return {
    ...meta,
    incomes,
    plannedPayments: payments,
    monthlyBudgetItems: budgets,
    savingsItems: savings,
    debtItems: debts,
    transactions,
    summary: {
      incomeExpected,
      incomeReal,
      totalExpensesBudget: plannedTotal,
      totalExpensesReal: actualTotal,
      availableToSpend: incomeReal - actualTotal,
      availableToBudget: incomeReal - plannedTotal,
      totalSaved: savings.reduce((sum, row) => sum + row.actualAmount, 0),
      totalDebtPaid: debts.reduce((sum, row) => sum + row.actualAmount, 0),
      varianceVsBudget: plannedTotal - actualTotal
    },
    charts: {
      topCategories,
      dailyBalance,
      expenseBreakdown: [
        { name: "Pagos programados", budget: sumBudget(payments), real: sumActual(payments), difference: sumDiff(payments) },
        { name: "Gastos", budget: sumBudget(budgets), real: sumActual(budgets), difference: sumDiff(budgets) },
        { name: "Ahorros", budget: sumBudget(savings), real: sumActual(savings), difference: sumDiff(savings) },
        { name: "Deudas", budget: sumBudget(debts), real: sumActual(debts), difference: sumDiff(debts) }
      ]
    },
    tables: {
      latestTransactions: [...transactions].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)).slice(0, 10),
      overspent,
      upcomingPayments,
      pendingIncome,
      pendingDebts
    }
  };
}

function getBudgetItems(monthId: number, table: string, withDate = false) {
  const select = withDate
    ? `SELECT id, category_name as categoryName, scheduled_date as scheduledDate, budget_amount as budgetAmount, completed FROM ${table} WHERE month_id = ? ORDER BY sort_order`
    : `SELECT id, category_name as categoryName, budget_amount as budgetAmount FROM ${table} WHERE month_id = ? ORDER BY sort_order`;
  return db.prepare(select).all(monthId) as Array<{ id: number; categoryName: string; scheduledDate?: string | null; budgetAmount: number; completed?: number }>;
}

function buildDailyBalance(periodStartDate: string, incomes: Array<{ incomeDate: string | null; realAmount: number }>, transactions: Array<{ occurredAt: string; totalAmount: number }>) {
  const incomeByDay = new Map<string, number>();
  const expenseByDay = new Map<string, number>();

  for (const income of incomes) {
    if (!income.incomeDate) continue;
    incomeByDay.set(income.incomeDate, (incomeByDay.get(income.incomeDate) ?? 0) + (income.realAmount ?? 0));
  }
  for (const tx of transactions) {
    expenseByDay.set(tx.occurredAt, (expenseByDay.get(tx.occurredAt) ?? 0) + tx.totalAmount);
  }

  let balance = 0;
  const rows: Array<{ date: string; expense: number; income: number; balance: number }> = [];
  for (let index = 0; index < 31; index++) {
    const date = format(addDays(parseISO(periodStartDate), index), "yyyy-MM-dd");
    const expense = expenseByDay.get(date) ?? 0;
    const income = incomeByDay.get(date) ?? 0;
    balance += income - expense;
    rows.push({ date, expense, income, balance });
  }
  return rows;
}

function sumBudget(rows: Array<{ budgetAmount: number }>) {
  return rows.reduce((sum, row) => sum + (row.budgetAmount ?? 0), 0);
}
function sumActual(rows: Array<{ actualAmount: number }>) {
  return rows.reduce((sum, row) => sum + row.actualAmount, 0);
}
function sumDiff(rows: Array<{ difference: number }>) {
  return rows.reduce((sum, row) => sum + row.difference, 0);
}

export function getDashboardPayload(monthId: number) {
  const detail = getMonthDetail(monthId);
  const months = getMonthList();
  const monthlyTrend = months.map((month) => {
    const item = getMonthDetail(month.id);
    return {
      label: `${item.year}-${String(item.monthNumber).padStart(2, "0")}`,
      incomeReal: item.summary.incomeReal,
      expenseReal: item.summary.totalExpensesReal,
      savingsReal: item.summary.totalSaved,
      debtReal: item.summary.totalDebtPaid
    };
  });

  return {
    month: detail,
    trends: monthlyTrend,
    annual: getAnnualSummary(detail.year)
  };
}

export function getAnnualSummary(year: number) {
  const months = getMonthList().filter((item) => item.year === year);
  const totals = months.map((month) => {
    const detail = getMonthDetail(month.id);
    return {
      monthId: month.id,
      label: month.name,
      monthNumber: month.monthNumber,
      incomeReal: detail.summary.incomeReal,
      expenseReal: detail.summary.totalExpensesReal,
      availableToSpend: detail.summary.availableToSpend,
      availableToBudget: detail.summary.availableToBudget,
      savingsReal: detail.summary.totalSaved,
      debtReal: detail.summary.totalDebtPaid
    };
  });

  return {
    year,
    months: totals,
    totals: {
      incomeReal: totals.reduce((sum, row) => sum + row.incomeReal, 0),
      expenseReal: totals.reduce((sum, row) => sum + row.expenseReal, 0),
      savingsReal: totals.reduce((sum, row) => sum + row.savingsReal, 0),
      debtReal: totals.reduce((sum, row) => sum + row.debtReal, 0)
    }
  };
}

export function upsertCategory(input: { name: string; type: string; color: string; isRecurrent: boolean }) {
  const user = ensureLocalUser();
  const existing = db.prepare("SELECT id FROM finance_categories WHERE name = ?").get(input.name) as { id: number } | undefined;
  if (existing) {
    db.prepare("UPDATE finance_categories SET type = ?, color = ?, is_recurrent = ? WHERE id = ?").run(input.type, input.color, input.isRecurrent ? 1 : 0, existing.id);
    return existing.id;
  }
  return Number(db.prepare("INSERT INTO finance_categories (user_id, name, type, color, is_recurrent) VALUES (?, ?, ?, ?, ?)").run(user.id, input.name, input.type, input.color, input.isRecurrent ? 1 : 0).lastInsertRowid);
}

export function saveGoal(input: { id?: number; name: string; targetAmount: number; currentAmount: number; targetDate: string | null; status: string }) {
  const user = ensureLocalUser();
  if (input.id) {
    db.prepare("UPDATE financial_goals SET name = ?, target_amount = ?, current_amount = ?, target_date = ?, status = ? WHERE id = ?")
      .run(input.name, input.targetAmount, input.currentAmount, input.targetDate, input.status, input.id);
    return input.id;
  }
  return Number(db.prepare("INSERT INTO financial_goals (user_id, name, target_amount, current_amount, target_date, status) VALUES (?, ?, ?, ?, ?, ?)").run(user.id, input.name, input.targetAmount, input.currentAmount, input.targetDate, input.status).lastInsertRowid);
}

export function deleteById(table: string, id: number) {
  const mapping: Record<string, string> = {
    transactions: "finance_transactions"
  };
  const target = mapping[table] ?? table;
  db.prepare(`DELETE FROM ${target} WHERE id = ?`).run(id);
}

export function saveIncome(input: { id?: number; monthId: number; name: string; incomeDate: string | null; expectedAmount: number; realAmount: number; financialMonthStart: string | null }) {
  if (input.id) {
    db.prepare(`
      UPDATE income_items
      SET name = ?, income_date = ?, expected_amount = ?, real_amount = ?, financial_month_start = ?
      WHERE id = ?
    `).run(input.name, input.incomeDate, input.expectedAmount, input.realAmount, input.financialMonthStart, input.id);
    return input.id;
  }
  return Number(db.prepare(`
    INSERT INTO income_items (month_id, name, income_date, expected_amount, real_amount, financial_month_start, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, COALESCE((SELECT MAX(sort_order) + 1 FROM income_items WHERE month_id = ?), 0))
  `).run(input.monthId, input.name, input.incomeDate, input.expectedAmount, input.realAmount, input.financialMonthStart, input.monthId).lastInsertRowid);
}

export function savePlannedPayment(input: { id?: number; monthId: number; categoryName: string; scheduledDate: string | null; budgetAmount: number; completed: boolean }) {
  if (input.id) {
    db.prepare("UPDATE planned_payments SET category_name = ?, scheduled_date = ?, budget_amount = ?, completed = ? WHERE id = ?")
      .run(input.categoryName, input.scheduledDate, input.budgetAmount, input.completed ? 1 : 0, input.id);
    return input.id;
  }
  return Number(db.prepare(`
    INSERT INTO planned_payments (month_id, category_name, scheduled_date, budget_amount, completed, sort_order)
    VALUES (?, ?, ?, ?, ?, COALESCE((SELECT MAX(sort_order) + 1 FROM planned_payments WHERE month_id = ?), 0))
  `).run(input.monthId, input.categoryName, input.scheduledDate, input.budgetAmount, input.completed ? 1 : 0, input.monthId).lastInsertRowid);
}

export function saveNamedBudgetRow(
  table: "monthly_budget_items" | "savings_items" | "debt_items",
  input: { id?: number; monthId: number; categoryName: string; budgetAmount: number }
) {
  if (input.id) {
    db.prepare(`UPDATE ${table} SET category_name = ?, budget_amount = ? WHERE id = ?`).run(input.categoryName, input.budgetAmount, input.id);
    return input.id;
  }
  return Number(db.prepare(`
    INSERT INTO ${table} (month_id, category_name, budget_amount, sort_order)
    VALUES (?, ?, ?, COALESCE((SELECT MAX(sort_order) + 1 FROM ${table} WHERE month_id = ?), 0))
  `).run(input.monthId, input.categoryName, input.budgetAmount, input.monthId).lastInsertRowid);
}

export function saveTransaction(input: { id?: number; monthId: number; occurredAt: string; totalAmount: number; categoryName: string | null; description: string | null }) {
  if (input.id) {
    db.prepare("UPDATE finance_transactions SET occurred_at = ?, total_amount = ?, category_name = ?, description = ? WHERE id = ?")
      .run(input.occurredAt, input.totalAmount, input.categoryName, input.description, input.id);
    return input.id;
  }
  return Number(db.prepare(`
    INSERT INTO finance_transactions (month_id, occurred_at, total_amount, category_name, description, sort_order)
    VALUES (?, ?, ?, ?, ?, COALESCE((SELECT MAX(sort_order) + 1 FROM finance_transactions WHERE month_id = ?), 0))
  `).run(input.monthId, input.occurredAt, input.totalAmount, input.categoryName, input.description, input.monthId).lastInsertRowid);
}

export function exportMonthWorkbook(monthId: number) {
  const detail = getMonthDetail(monthId);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detail.incomes), "Ingresos");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detail.plannedPayments), "Pagos");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detail.monthlyBudgetItems), "Gastos");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detail.savingsItems), "Ahorros");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detail.debtItems), "Deudas");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detail.transactions), "Transacciones");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detail.charts.dailyBalance), "Balance Diario");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
}

export function exportTransactionsCsv(monthId: number) {
  const detail = getMonthDetail(monthId);
  const ws = XLSX.utils.json_to_sheet(detail.transactions);
  return XLSX.utils.sheet_to_csv(ws);
}
