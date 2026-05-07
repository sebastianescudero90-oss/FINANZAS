export type MonthOption = {
  id: number;
  name: string;
  sheetName: string;
  monthNumber: number;
  periodStartDate: string;
  periodEndDate: string;
  year: number;
};

export type IncomeItem = {
  id: number;
  name: string;
  incomeDate: string | null;
  expectedAmount: number;
  realAmount: number;
  financialMonthStart: string | null;
};

export type BudgetItem = {
  id: number;
  categoryName: string;
  scheduledDate?: string | null;
  budgetAmount: number;
  actualAmount: number;
  difference: number;
  completed?: number;
};

export type Transaction = {
  id: number;
  occurredAt: string;
  totalAmount: number;
  categoryName: string | null;
  description: string | null;
};

export type Goal = {
  id: number;
  name: string;
  targetAmount: number;
  currentAmount: number;
  targetDate: string | null;
  status: string;
};

export type Category = {
  id: number;
  name: string;
  type: "planned_payment" | "monthly_budget" | "saving" | "debt" | "income" | "uncategorized";
  color: string;
  isRecurrent: number;
  isActive: number;
};

export type MonthDetail = MonthOption & {
  incomes: IncomeItem[];
  plannedPayments: BudgetItem[];
  monthlyBudgetItems: BudgetItem[];
  savingsItems: BudgetItem[];
  debtItems: BudgetItem[];
  transactions: Transaction[];
  summary: {
    incomeExpected: number;
    incomeReal: number;
    totalExpensesBudget: number;
    totalExpensesReal: number;
    availableToSpend: number;
    availableToBudget: number;
    totalSaved: number;
    totalDebtPaid: number;
    varianceVsBudget: number;
  };
  charts: {
    topCategories: Array<{ name: string; total: number; percentage: number }>;
    dailyBalance: Array<{ date: string; expense: number; income: number; balance: number }>;
    expenseBreakdown: Array<{ name: string; budget: number; real: number; difference: number }>;
  };
  tables: {
    latestTransactions: Transaction[];
    overspent: Array<{ categoryName: string; budgetAmount: number; actualAmount: number; difference: number }>;
    upcomingPayments: BudgetItem[];
    pendingIncome: IncomeItem[];
    pendingDebts: BudgetItem[];
  };
};

export type DashboardPayload = {
  month: MonthDetail;
  trends: Array<{ label: string; incomeReal: number; expenseReal: number; savingsReal: number; debtReal: number }>;
  annual: {
    year: number;
    months: Array<{
      monthId: number;
      label: string;
      monthNumber: number;
      incomeReal: number;
      expenseReal: number;
      availableToSpend: number;
      availableToBudget: number;
      savingsReal: number;
      debtReal: number;
    }>;
    totals: {
      incomeReal: number;
      expenseReal: number;
      savingsReal: number;
      debtReal: number;
    };
  };
};

export type SettingsPayload = {
  years: Array<{ id: number; value: number }>;
  categories: Category[];
  goals: Goal[];
};
