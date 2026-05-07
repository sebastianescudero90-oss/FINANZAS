import type { DashboardPayload, MonthDetail, MonthOption, SettingsPayload } from "../types";

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: {
      ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...options.headers
    }
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: "Error de red" }));
    throw new Error(error.message ?? "Error de red");
  }

  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export const api = {
  months: () => request<MonthOption[]>("/months"),
  monthDetail: (id: number) => request<MonthDetail>(`/months/${id}`),
  dashboard: (id: number) => request<DashboardPayload>(`/dashboard/${id}`),
  annual: (year: number) => request<DashboardPayload["annual"]>(`/annual/${year}`),
  settings: () => request<SettingsPayload>("/settings"),
  createMonth: (payload: { year: number; monthNumber: number; name: string; periodStartDate: string; periodEndDate: string }) => request<MonthDetail>("/months", { method: "POST", body: JSON.stringify(payload) }),
  updateMonth: (id: number, payload: { name: string; periodStartDate: string; periodEndDate: string }) => request<MonthDetail>(`/months/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  deleteMonth: (id: number) => request<void>(`/months/${id}`, { method: "DELETE" }),
  copyMonth: (targetMonthId: number, sourceMonthId: number) => request<MonthDetail>(`/months/${targetMonthId}/copy`, { method: "POST", body: JSON.stringify({ sourceMonthId }) }),
  saveCategory: (payload: { name: string; type: string; color: string; isRecurrent: boolean }) => request<{ id: number }>("/categories", { method: "POST", body: JSON.stringify(payload) }),
  saveGoal: (payload: { id?: number; name: string; targetAmount: number; currentAmount: number; targetDate: string | null; status: string }) => request<{ id: number }>("/goals", { method: "POST", body: JSON.stringify(payload) }),
  saveIncome: (payload: Record<string, unknown>) => request<{ id: number }>("/income-items", { method: "POST", body: JSON.stringify(payload) }),
  savePlannedPayment: (payload: Record<string, unknown>) => request<{ id: number }>("/planned-payments", { method: "POST", body: JSON.stringify(payload) }),
  saveBudgetItem: (payload: Record<string, unknown>) => request<{ id: number }>("/monthly_budget_items", { method: "POST", body: JSON.stringify(payload) }),
  saveSavingsItem: (payload: Record<string, unknown>) => request<{ id: number }>("/savings_items", { method: "POST", body: JSON.stringify(payload) }),
  saveDebtItem: (payload: Record<string, unknown>) => request<{ id: number }>("/debt_items", { method: "POST", body: JSON.stringify(payload) }),
  saveTransaction: (payload: Record<string, unknown>) => request<{ id: number }>("/transactions", { method: "POST", body: JSON.stringify(payload) }),
  remove: (table: string, id: number) => request<void>(`/${table}/${id}`, { method: "DELETE" }),
  importExcel: async (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return request<{ importedMonths: number; validation: { ok: boolean; errors: string[] } }>("/excel/import", { method: "POST", body: formData });
  },
  analyzeExcel: async (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return request("/excel/analyze", { method: "POST", body: formData });
  },
  exportMonthXlsxUrl: (monthId: number) => `/api/export/${monthId}.xlsx`,
  exportMonthCsvUrl: (monthId: number) => `/api/export/${monthId}.csv`
};
