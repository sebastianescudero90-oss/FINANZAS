import { Trash2, Upload } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useWorkspace } from "../App";
import { api } from "../lib/api";
import { currentMonth, money } from "../lib/format";

export function SettingsPage() {
  const { settings, months, currentMonthId, setCurrentMonthId, refreshWorkspace } = useWorkspace();
  const [monthForm, setMonthForm] = useState({
    year: 2026,
    monthNumber: 6,
    name: "Junio",
    periodStartDate: `${currentMonth()}-01`,
    periodEndDate: `${currentMonth()}-30`
  });
  const [monthEditorId, setMonthEditorId] = useState<number | null>(null);
  const [monthEditor, setMonthEditor] = useState({ name: "", periodStartDate: "", periodEndDate: "" });
  const [categoryForm, setCategoryForm] = useState({ name: "", type: "monthly_budget", color: "#14b8a6", isRecurrent: false });
  const [goalForm, setGoalForm] = useState({ name: "", targetAmount: 0, currentAmount: 0, targetDate: "", status: "active" });
  const [file, setFile] = useState<File | null>(null);
  const [copySourceMonthId, setCopySourceMonthId] = useState<number | null>(null);

  const selectedMonth = useMemo(
    () => months.find((month) => month.id === (monthEditorId ?? currentMonthId ?? -1)) ?? null,
    [months, monthEditorId, currentMonthId]
  );

  useEffect(() => {
    if (!selectedMonth) return;
    setMonthEditorId(selectedMonth.id);
    setMonthEditor({
      name: selectedMonth.name,
      periodStartDate: selectedMonth.periodStartDate,
      periodEndDate: selectedMonth.periodEndDate
    });
  }, [selectedMonth?.id]);

  if (!settings) return <div className="panel muted">Cargando configuracion...</div>;

  async function createMonth(event: FormEvent) {
    event.preventDefault();
    await api.createMonth(monthForm);
    await refreshWorkspace();
  }

  async function saveMonthDates(event: FormEvent) {
    event.preventDefault();
    if (!monthEditorId) return;
    await api.updateMonth(monthEditorId, monthEditor);
    await refreshWorkspace();
  }

  async function removeMonth(monthId: number) {
    const month = months.find((item) => item.id === monthId);
    if (!month) return;
    const confirmed = window.confirm(`Se eliminara ${month.year} - ${month.name} con todos sus datos asociados. Deseas continuar?`);
    if (!confirmed) return;
    await api.deleteMonth(monthId);
    if (currentMonthId === monthId) setCurrentMonthId(null);
    await refreshWorkspace();
  }

  async function createCategory(event: FormEvent) {
    event.preventDefault();
    await api.saveCategory(categoryForm);
    setCategoryForm({ ...categoryForm, name: "" });
    await refreshWorkspace();
  }

  async function createGoal(event: FormEvent) {
    event.preventDefault();
    await api.saveGoal({ ...goalForm, targetDate: goalForm.targetDate || null });
    setGoalForm({ name: "", targetAmount: 0, currentAmount: 0, targetDate: "", status: "active" });
    await refreshWorkspace();
  }

  return (
    <div className="stack">
      <section className="panel">
        <div className="panel-heading"><h2>Importar / exportar</h2><span>Excel original y futuros archivos</span></div>
        <div className="form-row">
          <input type="file" accept=".xlsx" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          <button className="primary" onClick={async () => { if (file) { await api.importExcel(file); await refreshWorkspace(); } }}>
            <Upload size={16} /> Importar Excel
          </button>
          <select value={copySourceMonthId ?? ""} onChange={(event) => setCopySourceMonthId(Number(event.target.value))}>
            <option value="">Mes origen para copiar</option>
            {months.map((month) => <option key={month.id} value={month.id}>{month.year} - {month.name}</option>)}
          </select>
          <button className="icon-text" onClick={async () => { if (copySourceMonthId && currentMonthId) { await api.copyMonth(currentMonthId, copySourceMonthId); await refreshWorkspace(); } }}>
            Copiar presupuesto
          </button>
        </div>
      </section>

      <section className="page-grid">
        <section className="panel">
          <div className="panel-heading"><h2>Crear mes / ano</h2><span>Nuevo periodo</span></div>
          <form className="form-row month-form-grid" onSubmit={createMonth}>
            <input type="number" value={monthForm.year} onChange={(event) => setMonthForm({ ...monthForm, year: Number(event.target.value) })} />
            <input type="number" min="1" max="12" value={monthForm.monthNumber} onChange={(event) => setMonthForm({ ...monthForm, monthNumber: Number(event.target.value) })} />
            <input value={monthForm.name} onChange={(event) => setMonthForm({ ...monthForm, name: event.target.value })} />
            <input type="date" value={monthForm.periodStartDate} onChange={(event) => setMonthForm({ ...monthForm, periodStartDate: event.target.value })} />
            <input type="date" value={monthForm.periodEndDate} onChange={(event) => setMonthForm({ ...monthForm, periodEndDate: event.target.value })} />
            <button className="primary">Crear periodo</button>
          </form>
        </section>

        <section className="panel">
          <div className="panel-heading"><h2>Editar o eliminar mes</h2><span>Control total del periodo</span></div>
          <form className="stack" onSubmit={saveMonthDates}>
            <div className="form-row month-form-grid">
              <select value={monthEditorId ?? ""} onChange={(event) => setMonthEditorId(Number(event.target.value))}>
                {months.map((month) => (
                  <option key={month.id} value={month.id}>
                    {month.year} - {month.name}
                  </option>
                ))}
              </select>
              <input value={monthEditor.name} placeholder="Nombre del mes" onChange={(event) => setMonthEditor({ ...monthEditor, name: event.target.value })} required />
              <input type="date" value={monthEditor.periodStartDate} onChange={(event) => setMonthEditor({ ...monthEditor, periodStartDate: event.target.value })} required />
              <input type="date" value={monthEditor.periodEndDate} onChange={(event) => setMonthEditor({ ...monthEditor, periodEndDate: event.target.value })} required />
              <button className="primary" disabled={!monthEditorId}>Guardar fechas</button>
              <button type="button" className="danger" disabled={!monthEditorId} onClick={async () => { if (monthEditorId) await removeMonth(monthEditorId); }}>
                <Trash2 size={16} /> Eliminar mes
              </button>
            </div>
          </form>
          <div className="table compact">
            {months.map((month) => (
              <div className="table-row month-row" key={month.id}>
                <strong>{month.year} - {month.name}</strong>
                <span>Inicio: {month.periodStartDate}</span>
                <span>Fin: {month.periodEndDate}</span>
                <button className="icon-only" onClick={async () => { await removeMonth(month.id); }}><Trash2 size={15} /></button>
              </div>
            ))}
          </div>
        </section>

        <section className="panel">
          <div className="panel-heading"><h2>Categorias</h2><span>Recurrentes y editables</span></div>
          <form className="form-row" onSubmit={createCategory}>
            <input value={categoryForm.name} placeholder="Nombre" onChange={(event) => setCategoryForm({ ...categoryForm, name: event.target.value })} required />
            <select value={categoryForm.type} onChange={(event) => setCategoryForm({ ...categoryForm, type: event.target.value })}>
              <option value="planned_payment">Pago programado</option>
              <option value="monthly_budget">Gasto</option>
              <option value="saving">Ahorro</option>
              <option value="debt">Deuda</option>
              <option value="income">Ingreso</option>
            </select>
            <input type="color" value={categoryForm.color} onChange={(event) => setCategoryForm({ ...categoryForm, color: event.target.value })} />
            <label className="check"><input type="checkbox" checked={categoryForm.isRecurrent} onChange={(event) => setCategoryForm({ ...categoryForm, isRecurrent: event.target.checked })} /> Recurrente</label>
            <button className="primary">Guardar categoria</button>
          </form>
          <div className="table compact">
            {settings.categories.map((category) => (
              <div className="table-row transaction-row" key={category.id}>
                <span className="swatch" style={{ background: category.color }} />
                <strong>{category.name}</strong>
                <span>{category.type}</span>
                <span>{category.isRecurrent ? "Si" : "No"}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="panel">
          <div className="panel-heading"><h2>Metas financieras</h2><span>Ahorro y salud financiera</span></div>
          <form className="form-row" onSubmit={createGoal}>
            <input value={goalForm.name} placeholder="Meta" onChange={(event) => setGoalForm({ ...goalForm, name: event.target.value })} required />
            <input type="number" value={goalForm.targetAmount || ""} placeholder="Objetivo" onChange={(event) => setGoalForm({ ...goalForm, targetAmount: Number(event.target.value) })} />
            <input type="number" value={goalForm.currentAmount || ""} placeholder="Actual" onChange={(event) => setGoalForm({ ...goalForm, currentAmount: Number(event.target.value) })} />
            <input type="date" value={goalForm.targetDate} onChange={(event) => setGoalForm({ ...goalForm, targetDate: event.target.value })} />
            <button className="primary">Crear meta</button>
          </form>
          <div className="cards-grid">
            {settings.goals.map((goal) => (
              <article className="mini-card" key={goal.id}>
                <strong>{goal.name}</strong>
                <span>{money(goal.currentAmount)} / {money(goal.targetAmount)}</span>
                <small>{goal.targetDate ?? "Sin fecha"}</small>
              </article>
            ))}
          </div>
        </section>

        <section className="panel">
          <div className="panel-heading"><h2>Anos cargados</h2><span>Base historica</span></div>
          <div className="budget-list">
            {settings.years.map((year) => (
              <article key={year.id}><strong>{year.value}</strong><span>{months.filter((item) => item.year === year.value).length} periodos</span></article>
            ))}
          </div>
        </section>
      </section>
    </div>
  );
}
