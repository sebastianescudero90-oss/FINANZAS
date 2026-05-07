import { Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useWorkspace } from "../App";
import { api } from "../lib/api";
import { money } from "../lib/format";
import type { BudgetItem, MonthDetail } from "../types";

type BudgetTable = "planned_payments" | "monthly_budget_items" | "savings_items" | "debt_items";

export function PlannerPage() {
  const { currentMonthId, currentMonth } = useWorkspace();
  const [detail, setDetail] = useState<MonthDetail | null>(null);
  const [search, setSearch] = useState("");
  const [transactionForm, setTransactionForm] = useState({ occurredAt: currentMonth?.periodStartDate ?? "", totalAmount: 0, categoryName: "", description: "" });

  async function load() {
    if (!currentMonthId) return;
    const data = await api.monthDetail(currentMonthId);
    setDetail(data);
    setTransactionForm((prev) => ({ ...prev, occurredAt: data.periodStartDate }));
  }

  useEffect(() => { void load(); }, [currentMonthId]);

  const filteredTransactions = useMemo(() => {
    if (!detail) return [];
    return detail.transactions.filter((item) => {
      const value = `${item.occurredAt} ${item.categoryName ?? ""} ${item.description ?? ""}`.toLowerCase();
      return value.includes(search.toLowerCase());
    });
  }, [detail, search]);

  if (!currentMonthId || !detail) return <div className="panel muted">Cargando planeador...</div>;

  const dateOutsideRange = transactionForm.occurredAt < detail.periodStartDate || transactionForm.occurredAt > detail.periodEndDate;

  return (
    <div className="stack">
      <section className="page-grid">
        <IncomeSection month={detail} onSaved={load} />
        <BudgetSection title="Pagos programados" table="planned_payments" rows={detail.plannedPayments} monthId={detail.id} onSaved={load} withDate />
        <BudgetSection title="Presupuesto mensual de gastos" table="monthly_budget_items" rows={detail.monthlyBudgetItems} monthId={detail.id} onSaved={load} />
        <BudgetSection title="Ahorros" table="savings_items" rows={detail.savingsItems} monthId={detail.id} onSaved={load} />
        <BudgetSection title="Deudas" table="debt_items" rows={detail.debtItems} monthId={detail.id} onSaved={load} />
      </section>

      <section className="panel">
        <div className="panel-heading"><h2>Registro de transacciones</h2><span>{detail.periodStartDate} a {detail.periodEndDate}</span></div>
        <form className="form-row" onSubmit={async (event) => {
          event.preventDefault();
          await api.saveTransaction({
            monthId: detail.id,
            occurredAt: transactionForm.occurredAt,
            totalAmount: Number(transactionForm.totalAmount),
            categoryName: transactionForm.categoryName || null,
            description: transactionForm.description || null
          });
          setTransactionForm({ occurredAt: detail.periodStartDate, totalAmount: 0, categoryName: "", description: "" });
          await load();
        }}>
          <input type="date" value={transactionForm.occurredAt} onChange={(event) => setTransactionForm({ ...transactionForm, occurredAt: event.target.value })} required />
          <input type="number" min="0" value={transactionForm.totalAmount || ""} placeholder="Monto" onChange={(event) => setTransactionForm({ ...transactionForm, totalAmount: Number(event.target.value) })} required />
          <input value={transactionForm.categoryName} placeholder="Categoría" onChange={(event) => setTransactionForm({ ...transactionForm, categoryName: event.target.value })} />
          <input value={transactionForm.description} placeholder="Descripción" onChange={(event) => setTransactionForm({ ...transactionForm, description: event.target.value })} />
          <button className="primary"><Plus size={16} /> Guardar</button>
        </form>
        {(dateOutsideRange || !transactionForm.categoryName) && (
          <div className="inline-alert">
            {dateOutsideRange && <span>La fecha está fuera del mes financiero seleccionado.</span>}
            {!transactionForm.categoryName && <span>La transacción quedará sin categoría y no alimentará rubros.</span>}
          </div>
        )}

        <div className="table-toolbar">
          <input value={search} placeholder="Buscar transacción" onChange={(event) => setSearch(event.target.value)} />
        </div>
        <div className="table">
          <PlannerHeader className="transaction-row planner-header-row" labels={["FECHA", "CATEGORIA", "DESCRIPCION", "TOTAL", "ACCIONES"]} />
          {filteredTransactions.map((item) => (
            <div className="table-row transaction-row" key={item.id}>
              <strong>{item.occurredAt}</strong>
              <span>{item.categoryName ?? "Sin categoría"}</span>
              <span>{item.description ?? ""}</span>
              <strong>{money(item.totalAmount)}</strong>
              <button className="icon-only" onClick={async () => { await api.remove("transactions", item.id); await load(); }}><Trash2 size={15} /></button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function IncomeSection({ month, onSaved }: { month: MonthDetail; onSaved: () => Promise<void> }) {
  const [form, setForm] = useState({ name: "", incomeDate: month.periodStartDate, expectedAmount: 0, realAmount: 0, financialMonthStart: month.periodStartDate });
  return (
    <section className="panel">
      <div className="panel-heading"><h2>Ingresos</h2><span>{money(month.summary.incomeReal)} reales</span></div>
      <form className="form-row" onSubmit={async (event) => {
        event.preventDefault();
        await api.saveIncome({ monthId: month.id, ...form, expectedAmount: Number(form.expectedAmount), realAmount: Number(form.realAmount) });
        setForm({ ...form, name: "", expectedAmount: 0, realAmount: 0 });
        await onSaved();
      }}>
        <input value={form.name} placeholder="Nombre ingreso" onChange={(event) => setForm({ ...form, name: event.target.value })} required />
        <input type="date" value={form.incomeDate} onChange={(event) => setForm({ ...form, incomeDate: event.target.value })} />
        <input type="number" value={form.expectedAmount || ""} placeholder="Esperado" onChange={(event) => setForm({ ...form, expectedAmount: Number(event.target.value) })} />
        <input type="number" value={form.realAmount || ""} placeholder="Real" onChange={(event) => setForm({ ...form, realAmount: Number(event.target.value) })} />
        <button className="primary"><Plus size={16} /> Agregar</button>
      </form>
      <div className="table">
        <PlannerHeader className="planner-income-row planner-header-row" labels={["NOMBRE DEL INGRESO", "FECHA", "ESPERADO", "REAL", "ACCIONES"]} />
        {month.incomes.map((item) => (
          <div className="table-row planner-income-row" key={item.id}>
            <strong>{item.name}</strong>
            <span>{item.incomeDate ?? "Sin fecha"}</span>
            <span>{money(item.expectedAmount)}</span>
            <span>{money(item.realAmount)}</span>
            <button className="icon-only" onClick={async () => { await api.remove("income_items", item.id); await onSaved(); }}><Trash2 size={15} /></button>
          </div>
        ))}
      </div>
    </section>
  );
}

function BudgetSection({
  title,
  table,
  rows,
  monthId,
  onSaved,
  withDate = false
}: {
  title: string;
  table: BudgetTable;
  rows: BudgetItem[];
  monthId: number;
  onSaved: () => Promise<void>;
  withDate?: boolean;
}) {
  const [form, setForm] = useState({ categoryName: "", scheduledDate: "", budgetAmount: 0, completed: false });

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const payload = {
      monthId,
      categoryName: form.categoryName,
      budgetAmount: Number(form.budgetAmount),
      ...(withDate ? { scheduledDate: form.scheduledDate || null, completed: form.completed } : {})
    };
    if (table === "planned_payments") await api.savePlannedPayment(payload);
    if (table === "monthly_budget_items") await api.saveBudgetItem(payload);
    if (table === "savings_items") await api.saveSavingsItem(payload);
    if (table === "debt_items") await api.saveDebtItem(payload);
    setForm({ categoryName: "", scheduledDate: "", budgetAmount: 0, completed: false });
    await onSaved();
  };

  return (
    <section className="panel">
      <div className="panel-heading"><h2>{title}</h2><span>{money(rows.reduce((sum, row) => sum + row.actualAmount, 0))} real</span></div>
      <form className="form-row" onSubmit={save}>
        <input value={form.categoryName} placeholder="Nombre" onChange={(event) => setForm({ ...form, categoryName: event.target.value })} required />
        {withDate && <input type="date" value={form.scheduledDate} onChange={(event) => setForm({ ...form, scheduledDate: event.target.value })} />}
        <input type="number" value={form.budgetAmount || ""} placeholder="Presupuesto" onChange={(event) => setForm({ ...form, budgetAmount: Number(event.target.value) })} required />
        {withDate && <label className="check"><input type="checkbox" checked={form.completed} onChange={(event) => setForm({ ...form, completed: event.target.checked })} /> Realizado</label>}
        <button className="primary"><Plus size={16} /> Agregar</button>
      </form>

      <div className="table">
        <PlannerHeader
          className="planner-budget-row planner-header-row"
          labels={["NOMBRE DEL PAGO", "FECHA", "PRESUPUESTO", "REAL", "DIFERENCIA", "ACCIONES"]}
        />
        {rows.map((row) => (
          <div className="table-row planner-budget-row" key={row.id}>
            <strong>{row.categoryName}</strong>
            <span>{row.scheduledDate ?? "Sin fecha"}</span>
            <span>{money(row.budgetAmount)}</span>
            <span>{money(row.actualAmount)}</span>
            <span className={row.difference < 0 ? "text-bad" : "text-good"}>{money(row.difference)}</span>
            <button className="icon-only" onClick={async () => { await api.remove(table, row.id); await onSaved(); }}><Trash2 size={15} /></button>
          </div>
        ))}
      </div>
    </section>
  );
}

function PlannerHeader({ labels, className }: { labels: string[]; className: string }) {
  return (
    <div className={`table-row ${className}`}>
      {labels.map((label) => <strong key={label}>{label}</strong>)}
    </div>
  );
}
