import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useWorkspace } from "../App";
import { api } from "../lib/api";
import { money } from "../lib/format";
import type { DashboardPayload } from "../types";

export function ReportsPage() {
  const { currentMonthId, currentMonth } = useWorkspace();
  const [data, setData] = useState<DashboardPayload | null>(null);

  useEffect(() => {
    if (!currentMonthId) return;
    void api.dashboard(currentMonthId).then(setData);
  }, [currentMonthId]);

  if (!currentMonthId || !currentMonth) return <div className="panel muted">No hay mes seleccionado.</div>;
  if (!data) return <div className="panel muted">Cargando reportes...</div>;

  return (
    <div className="page-grid">
      <section className="panel wide">
        <div className="panel-heading"><h2>Comparativo mes a mes</h2><span>{currentMonth.year}</span></div>
        <ResponsiveContainer width="100%" height={320}>
          <LineChart data={data.annual.months}>
            <CartesianGrid strokeDasharray="3 3" stroke="#253041" />
            <XAxis dataKey="label" />
            <YAxis tickFormatter={(value) => `${Math.round(Number(value) / 1000000)}M`} />
            <Tooltip formatter={(value) => money(Number(value))} />
            <Legend />
            <Line dataKey="incomeReal" name="Ingresos" stroke="#14b8a6" strokeWidth={3} />
            <Line dataKey="expenseReal" name="Gastos" stroke="#ef4444" strokeWidth={3} />
            <Line dataKey="savingsReal" name="Ahorros" stroke="#3b82f6" strokeWidth={3} />
            <Line dataKey="debtReal" name="Deudas" stroke="#f59e0b" strokeWidth={3} />
          </LineChart>
        </ResponsiveContainer>
      </section>

      <section className="panel wide">
        <div className="panel-heading"><h2>Vista anual consolidada</h2><span>Disponible y presupuestación</span></div>
        <ResponsiveContainer width="100%" height={320}>
          <BarChart data={data.annual.months}>
            <CartesianGrid strokeDasharray="3 3" stroke="#253041" />
            <XAxis dataKey="label" />
            <YAxis tickFormatter={(value) => `${Math.round(Number(value) / 1000000)}M`} />
            <Tooltip formatter={(value) => money(Number(value))} />
            <Legend />
            <Bar dataKey="availableToSpend" name="Disponible para gastar" fill="#22c55e" />
            <Bar dataKey="availableToBudget" name="Disponible para presupuestar" fill="#3b82f6" />
          </BarChart>
        </ResponsiveContainer>
      </section>

      <section className="panel">
        <div className="panel-heading"><h2>Totales del año</h2><span>{data.annual.year}</span></div>
        <div className="budget-list">
          <article><strong>Ingresos reales</strong><span>{money(data.annual.totals.incomeReal)}</span></article>
          <article><strong>Gastos reales</strong><span>{money(data.annual.totals.expenseReal)}</span></article>
          <article><strong>Ahorros</strong><span>{money(data.annual.totals.savingsReal)}</span></article>
          <article><strong>Deudas</strong><span>{money(data.annual.totals.debtReal)}</span></article>
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading"><h2>Top 10 categorías</h2><span>Mes actual</span></div>
        <div className="budget-list">
          {data.month.charts.topCategories.map((item) => (
            <article key={item.name}>
              <strong>{item.name}</strong>
              <span>{money(item.total)} ({item.percentage.toFixed(1)}%)</span>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
