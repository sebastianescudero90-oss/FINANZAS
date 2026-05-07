import { addDays, format, parseISO } from "date-fns";
import XLSX from "xlsx";

export type WorkbookSummary = {
  workbookPath: string;
  sheets: SheetAnalysis[];
};

export type SheetAnalysis = {
  sheetName: string;
  displayMonth: string;
  periodStartDate: string | null;
  periodEndDate: string | null;
  sections: {
    incomes: IncomeRow[];
    plannedPayments: BudgetRow[];
    monthlyBudgetItems: BudgetRow[];
    savingsItems: BudgetRow[];
    debtItems: BudgetRow[];
    transactions: TransactionRow[];
  };
  formulas: {
    incomeExpectedTotal: number;
    incomeRealTotal: number;
    plannedPaymentsBudget: number;
    plannedPaymentsReal: number;
    monthlyBudgetBudget: number;
    monthlyBudgetReal: number;
    savingsBudget: number;
    savingsReal: number;
    debtsBudget: number;
    debtsReal: number;
    totalExpensesBudget: number;
    totalExpensesReal: number;
    availableToSpend: number;
    availableToBudget: number;
  };
  charts: {
    topSpending: SpendingShare[];
    balanceDaily: DailyBalanceRow[];
    expenseBreakdown: ExpenseBreakdownRow[];
  };
};

export type IncomeRow = {
  name: string;
  date: string | null;
  expected: number | null;
  real: number | null;
  financialMonthStart: string | null;
};

export type BudgetRow = {
  name: string;
  date: string | null;
  budget: number | null;
  real: number | null;
  difference: number | null;
  completed: boolean;
};

export type TransactionRow = {
  date: string | null;
  total: number | null;
  category: string | null;
  description: string | null;
};

export type SpendingShare = {
  name: string;
  total: number;
  percentage: number;
};

export type DailyBalanceRow = {
  date: string;
  expense: number;
  income: number;
  balance: number;
};

export type ExpenseBreakdownRow = {
  name: string;
  budget: number;
  real: number;
  difference: number;
};

export type ParsedWorkbook = {
  sourcePath: string;
  monthlySheets: SheetAnalysis[];
};

const MONTH_SHEETS = ["ENE", "FEB", "MAR", "ABR", "MAY"];
const MONTH_NAMES: Record<string, string> = {
  ENE: "Enero",
  FEB: "Febrero",
  MAR: "Marzo",
  ABR: "Abril",
  MAY: "Mayo"
};

export function analyzeWorkbookFromFile(path: string): ParsedWorkbook {
  const workbook = XLSX.readFile(path, { cellFormula: true, cellDates: false });
  return parseWorkbook(workbook, path);
}

export function analyzeWorkbookFromBuffer(buffer: Buffer, sourcePath = "upload.xlsx"): ParsedWorkbook {
  const workbook = XLSX.read(buffer, { type: "buffer", cellFormula: true, cellDates: false });
  return parseWorkbook(workbook, sourcePath);
}

function parseWorkbook(workbook: XLSX.WorkBook, sourcePath: string): ParsedWorkbook {
  const monthlySheets = MONTH_SHEETS.filter((name) => workbook.SheetNames.includes(name)).map((sheetName) => {
    const sheet = workbook.Sheets[sheetName];
    const rows = sheetToMatrix(sheet);
    return analyzeMonthlySheet(sheetName, rows);
  });

  return { sourcePath, monthlySheets };
}

function sheetToMatrix(sheet: XLSX.WorkSheet) {
  const ref = sheet["!ref"];
  if (!ref) return [];
  const range = XLSX.utils.decode_range(ref);
  const rows: unknown[][] = [];
  for (let row = 0; row <= range.e.r; row++) {
    const current: unknown[] = [];
    for (let col = 0; col <= range.e.c; col++) {
      const cell = sheet[XLSX.utils.encode_cell({ r: row, c: col })];
      current.push(cell?.v ?? null);
    }
    rows.push(current);
  }
  return rows;
}

function analyzeMonthlySheet(sheetName: string, rows: unknown[][]): SheetAnalysis {
  const incomeHeader = findRow(rows, "NOMBRE INGRESO");
  const paymentsHeader = findRow(rows, "NOMBRE DEL PAGO");
  const transactionsHeader = findRow(rows, "REGISTRO DE TRANSACCIONES");
  const spendingHeader = findRowAfter(rows, "NOMBRE GASTO MENSUAL", transactionsHeader + 1);
  const expensesSummaryHeader = findRow(rows, "ASÍ SE VEN TUS GASTOS");
  const balanceHeader = findRow(rows, "BALANCE DIARIO");
  const debtHeader = findRow(rows, "NOMBRE DE LA DEUDA");

  const incomes = parseIncomes(rows, incomeHeader + 2);
  const plannedPayments = parseBudgetSection(rows, paymentsHeader + 1, 2, 4, 5, 6, 7, 0);
  const monthlyBudgetItems = parseBudgetSection(rows, paymentsHeader + 1, 9, null, 11, 12, 13);
  const savingsItems = parseBudgetSection(rows, paymentsHeader + 1, 15, null, 17, 18, 19);
  const debtItems = parseBudgetSection(rows, debtHeader + 1, 15, null, 17, 18, 19);
  const transactions = parseTransactions(rows, transactionsHeader + 2, expensesSummaryHeader - 1);
  const topSpending = parseSpendingShare(rows, spendingHeader + 1, expensesSummaryHeader - 1);
  const balanceDaily = parseDailyBalance(rows, balanceHeader + 2);
  const expenseBreakdown = parseExpenseBreakdown(rows, expensesSummaryHeader + 2);

  const periodStartDate = incomes.find((item) => item.financialMonthStart)?.financialMonthStart ?? balanceDaily[0]?.date ?? null;
  const periodEndDate = periodStartDate ? format(addDays(parseISO(periodStartDate), 30), "yyyy-MM-dd") : balanceDaily.at(-1)?.date ?? null;

  const formulas = {
    incomeExpectedTotal: sumNumbers(incomes.map((item) => item.expected)),
    incomeRealTotal: sumNumbers(incomes.map((item) => item.real)),
    plannedPaymentsBudget: sumNumbers(plannedPayments.map((item) => item.budget)),
    plannedPaymentsReal: sumNumbers(plannedPayments.map((item) => item.real)),
    monthlyBudgetBudget: sumNumbers(monthlyBudgetItems.map((item) => item.budget)),
    monthlyBudgetReal: sumNumbers(monthlyBudgetItems.map((item) => item.real)),
    savingsBudget: sumNumbers(savingsItems.map((item) => item.budget)),
    savingsReal: sumNumbers(savingsItems.map((item) => item.real)),
    debtsBudget: sumNumbers(debtItems.map((item) => item.budget)),
    debtsReal: sumNumbers(debtItems.map((item) => item.real)),
    totalExpensesBudget: sumNumbers([
      sumNumbers(plannedPayments.map((item) => item.budget)),
      sumNumbers(monthlyBudgetItems.map((item) => item.budget)),
      sumNumbers(savingsItems.map((item) => item.budget)),
      sumNumbers(debtItems.map((item) => item.budget))
    ]),
    totalExpensesReal: sumNumbers(transactions.map((item) => item.total)),
    availableToSpend: asNumber(getCell(rows, incomeHeader + 4, 1)),
    availableToBudget: asNumber(getCell(rows, incomeHeader + 4, 11))
  };

  return {
    sheetName,
    displayMonth: MONTH_NAMES[sheetName] ?? sheetName,
    periodStartDate,
    periodEndDate,
    sections: {
      incomes,
      plannedPayments,
      monthlyBudgetItems,
      savingsItems,
      debtItems,
      transactions
    },
    formulas,
    charts: {
      topSpending,
      balanceDaily,
      expenseBreakdown
    }
  };
}

function parseIncomes(rows: unknown[][], startRow: number) {
  const result: IncomeRow[] = [];
  for (let row = startRow; row < rows.length; row++) {
    const name = cellText(rows, row, 15);
    if (name === "TOTAL") break;
    if (!name) continue;
    result.push({
      name,
      date: normalizeDate(getCell(rows, row, 16)),
      expected: parseCurrency(getCell(rows, row, 17)),
      real: parseCurrency(getCell(rows, row, 18)),
      financialMonthStart: normalizeDate(getCell(rows, row, 19))
    });
  }
  return result;
}

function parseBudgetSection(
  rows: unknown[][],
  startRow: number,
  nameCol: number,
  dateCol: number | null,
  budgetCol: number,
  realCol: number,
  diffCol: number,
  completedCol?: number
) {
  const result: BudgetRow[] = [];
  for (let row = startRow; row < rows.length; row++) {
    const name = cellText(rows, row, nameCol);
    if (name === "TOTAL") break;
    if (!name) continue;
    result.push({
      name,
      date: dateCol === null ? null : normalizeDate(getCell(rows, row, dateCol)),
      budget: parseCurrency(getCell(rows, row, budgetCol)),
      real: parseCurrency(getCell(rows, row, realCol)),
      difference: parseCurrency(getCell(rows, row, diffCol)),
      completed: completedCol !== undefined ? normalizeBoolean(cellText(rows, row, completedCol)) : false
    });
  }
  return result;
}

function parseTransactions(rows: unknown[][], startRow: number, endRow: number) {
  const result: TransactionRow[] = [];
  for (let row = startRow; row <= endRow; row++) {
    const date = normalizeDate(getCell(rows, row, 1));
    const total = parseCurrency(getCell(rows, row, 3));
    const category = cellText(rows, row, 6) || null;
    const description = cellText(rows, row, 10) || null;
    if (!date && total === null && !category && !description) continue;
    result.push({ date, total, category, description });
  }
  return result;
}

function parseSpendingShare(rows: unknown[][], startRow: number, endRow: number) {
  const result: SpendingShare[] = [];
  for (let row = startRow; row <= endRow; row++) {
    const name = cellText(rows, row, 15);
    if (!name) continue;
    if (name === "NOMBRE GASTO MENSUAL") continue;
    const total = parseCurrency(getCell(rows, row, 18));
    const percentage = parsePercentage(getCell(rows, row, 19));
    if (total === null) continue;
    result.push({ name, total, percentage: percentage ?? 0 });
  }
  return result;
}

function parseExpenseBreakdown(rows: unknown[][], startRow: number) {
  const result: ExpenseBreakdownRow[] = [];
  for (let row = startRow; row < rows.length; row++) {
    const name = cellText(rows, row, 15);
    if (!name) continue;
    if (name === "TOTAL") {
      result.push({
        name,
        budget: parseCurrency(getCell(rows, row, 17)) ?? 0,
        real: parseCurrency(getCell(rows, row, 18)) ?? 0,
        difference: parseCurrency(getCell(rows, row, 19)) ?? 0
      });
      break;
    }
    result.push({
      name,
      budget: parseCurrency(getCell(rows, row, 17)) ?? 0,
      real: parseCurrency(getCell(rows, row, 18)) ?? 0,
      difference: parseCurrency(getCell(rows, row, 19)) ?? 0
    });
  }
  return result;
}

function parseDailyBalance(rows: unknown[][], startRow: number) {
  const result: DailyBalanceRow[] = [];
  for (let row = startRow; row < rows.length; row++) {
    const date = normalizeDate(getCell(rows, row, 15));
    if (!date) {
      if (result.length) break;
      continue;
    }
    result.push({
      date,
      expense: parseCurrency(getCell(rows, row, 17)) ?? 0,
      income: parseCurrency(getCell(rows, row, 18)) ?? 0,
      balance: parseCurrency(getCell(rows, row, 19)) ?? 0
    });
  }
  return result;
}

function findRow(rows: unknown[][], value: string) {
  const index = rows.findIndex((row) => row.some((cell) => normalizeText(cell) === normalizeText(value)));
  if (index === -1) throw new Error(`No se encontro la fila para ${value}`);
  return index;
}

function findRowAfter(rows: unknown[][], value: string, fromRow: number) {
  const index = rows.findIndex((row, rowIndex) => rowIndex >= fromRow && row.some((cell) => normalizeText(cell) === normalizeText(value)));
  if (index === -1) throw new Error(`No se encontro la fila posterior para ${value}`);
  return index;
}

function getCell(rows: unknown[][], row: number, col: number) {
  return rows[row]?.[col] ?? "";
}

function cellText(rows: unknown[][], row: number, col: number) {
  return normalizeText(getCell(rows, row, col));
}

function normalizeText(value: unknown) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function normalizeDate(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (!parsed) return null;
    return format(new Date(parsed.y, parsed.m - 1, parsed.d), "yyyy-MM-dd");
  }
  const text = normalizeText(value);
  if (!text) return null;
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return text;
  return format(parsed, "yyyy-MM-dd");
}

function normalizeBoolean(value: unknown) {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  const text = normalizeText(value);
  if (!text) return false;
  return text.toUpperCase() === "TRUE";
}

function parseCurrency(value: unknown) {
  if (typeof value === "number") return value;
  const text = normalizeText(value);
  if (!text) return null;
  const normalized = text
    .replace(/\$/g, "")
    .replace(/\s/g, "")
    .replace(/\./g, "")
    .replace(/,/g, "");
  if (!normalized || normalized === "-") return null;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function parsePercentage(value: unknown) {
  if (typeof value === "number") return value * 100;
  const text = normalizeText(value);
  if (!text) return null;
  const number = Number(text.replace("%", ""));
  return Number.isFinite(number) ? number : null;
}

function sumNumbers(values: Array<number | null>) {
  return values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
}

function asNumber(value: unknown) {
  return parseCurrency(value) ?? 0;
}
