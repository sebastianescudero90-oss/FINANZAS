import { ArrowDownCircle, ArrowUpCircle, BadgeDollarSign, PiggyBank, Scale, Wallet } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import type { NameType, ValueType } from "recharts/types/component/DefaultTooltipContent";
import { useWorkspace } from "../App";
import { api } from "../lib/api";
import { money } from "../lib/format";
import type { DashboardPayload } from "../types";

const TOP_CATEGORY_COLORS = ["#22d3ee", "#3b82f6", "#8b5cf6", "#14b8a6", "#f59e0b", "#f43f5e", "#06b6d4", "#a855f7", "#10b981", "#6366f1"];
const SUMMARY_COLORS = ["#38bdf8", "#3b82f6", "#14b8a6", "#8b5cf6"];
const CHART_GRID = "#1f2a44";
const CHART_AXIS = "#8aa0c2";

function formatTooltipValue(value: ValueType | undefined) {
  return money(Number(value ?? 0));
}

function Stat({ label, value, icon: Icon }: { label: string; value: string; icon: typeof ArrowUpCircle }) {
  return <article className="stat"><Icon size={20} /><span>{label}</span><strong>{value}</strong></article>;
}

export function DashboardPage() {
  const { currentMonthId } = useWorkspace();
  const [data, setData] = useState<DashboardPayload | null>(null);

  useEffect(() => {
    if (!currentMonthId) return;
    void api.dashboard(currentMonthId).then(setData);
  }, [currentMonthId]);

  const tooltipStyle = useMemo(() => ({
    backgroundColor: "rgba(8, 15, 30, 0.94)",
    border: "1px solid rgba(67, 86, 128, 0.65)",
    borderRadius: "12px",
    color: "#e2e8f0",
    boxShadow: "0 18px 40px rgba(2, 8, 23, 0.42)"
  }), []);

  if (!currentMonthId) return <div className="panel muted">No hay meses cargados.</div>;
  if (!data) return <div className="panel muted">Cargando dashboard...</div>;

  const month = data.month;
  const summaryBreakdown = month.charts.expenseBreakdown.map((item, index) => ({
    ...item,
    total: item.real,
    percentage: month.summary.totalExpensesReal > 0 ? (item.real / month.summary.totalExpensesReal) * 100 : 0,
    color: SUMMARY_COLORS[index % SUMMARY_COLORS.length]
  }));

  return (
    <div className="stack">
      <section className="stats-grid">
        <Stat label="Ingresos reales" value={money(month.summary.incomeReal)} icon={ArrowUpCircle} />
        <Stat label="Gastos reales" value={money(month.summary.totalExpensesReal)} icon={ArrowDownCircle} />
        <Stat label="Disponible para gastar" value={money(month.summary.availableToSpend)} icon={Wallet} />
        <Stat label="Disponible para presupuestar" value={money(month.summary.availableToBudget)} icon={Scale} />
        <Stat label="Total ahorrado" value={money(month.summary.totalSaved)} icon={PiggyBank} />
        <Stat label="Pagado a deudas" value={money(month.summary.totalDebtPaid)} icon={BadgeDollarSign} />
      </section>

      <div className="page-grid">
        <section className="panel wide glass-panel">
          <div className="panel-heading"><h2>Ingresos vs gastos por mes</h2><span>Vista acumulada</span></div>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={data.trends} barGap={10}>
              <defs>
                <linearGradient id="incomeBar" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#5eead4" />
                  <stop offset="100%" stopColor="#0f766e" />
                </linearGradient>
                <linearGradient id="expenseBar" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#f472b6" />
                  <stop offset="100%" stopColor="#7c3aed" />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="4 6" stroke={CHART_GRID} vertical={false} />
              <XAxis dataKey="label" tick={{ fill: CHART_AXIS, fontSize: 12 }} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={(value) => `${Math.round(Number(value) / 1000000)}M`} tick={{ fill: CHART_AXIS, fontSize: 12 }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "rgba(59, 130, 246, 0.08)" }} formatter={(value: ValueType | undefined) => formatTooltipValue(value)} />
              <Legend wrapperStyle={{ color: "#cbd5e1", paddingTop: 12 }} />
              <Bar dataKey="incomeReal" name="Ingresos" fill="url(#incomeBar)" radius={[10, 10, 0, 0]} />
              <Bar dataKey="expenseReal" name="Gastos" fill="url(#expenseBar)" radius={[10, 10, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </section>

        <section className="panel wide glass-panel">
          <div className="panel-heading"><h2>Distribucion del gasto</h2><span>Categorias y rubros del mes</span></div>
          <div className="dashboard-donut-grid">
            <DonutCard
              title="Gasto por categoria"
              subtitle="Top 10"
              centerLabel="Top categorias"
              centerValue={money(month.summary.totalExpensesReal)}
              data={month.charts.topCategories.map((item, index) => ({
                name: item.name,
                total: item.total,
                percentage: item.percentage,
                color: TOP_CATEGORY_COLORS[index % TOP_CATEGORY_COLORS.length]
              }))}
            />
            <DonutCard
              title="Pagos, gastos, ahorros y deudas"
              subtitle="% y valor real"
              centerLabel="Total ejecutado"
              centerValue={money(month.summary.totalExpensesReal)}
              data={summaryBreakdown}
            />
          </div>
        </section>

        <section className="panel glass-panel">
          <div className="panel-heading"><h2>Alertas rapidas</h2><span>Mes actual</span></div>
          <div className="insights">
            {month.tables.overspent.slice(0, 5).map((item) => (
              <article key={item.categoryName} className="insight warning">
                <strong>{item.categoryName}</strong>
                <span>Supero el presupuesto por {money(Math.abs(item.difference))}</span>
              </article>
            ))}
            {month.transactions.filter((item) => !item.categoryName).length > 0 && (
              <article className="insight info">
                <strong>Transacciones sin categoria</strong>
                <span>Hay movimientos que no alimentan ningun rubro.</span>
              </article>
            )}
            {!month.tables.overspent.length && (
              <article className="insight success">
                <strong>Sin sobrepresupuestos</strong>
                <span>Este periodo no tiene rubros pasados del tope registrado.</span>
              </article>
            )}
          </div>
        </section>

        <section className="panel wide glass-panel">
          <div className="panel-heading"><h2>Evolucion diaria del balance</h2><span>{month.periodStartDate} a {month.periodEndDate}</span></div>
          <ResponsiveContainer width="100%" height={300}>
            <AreaChart data={month.charts.dailyBalance}>
              <defs>
                <linearGradient id="balanceFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#22d3ee" stopOpacity={0.42} />
                  <stop offset="100%" stopColor="#0f172a" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="4 6" stroke={CHART_GRID} vertical={false} />
              <XAxis dataKey="date" tickFormatter={(value) => value.slice(5)} tick={{ fill: CHART_AXIS, fontSize: 12 }} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={(value) => `${Math.round(Number(value) / 1000000)}M`} tick={{ fill: CHART_AXIS, fontSize: 12 }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={tooltipStyle} formatter={(value: ValueType | undefined) => formatTooltipValue(value)} />
              <Area type="monotone" dataKey="balance" name="Balance" stroke="#22d3ee" strokeWidth={3} fill="url(#balanceFill)" />
            </AreaChart>
          </ResponsiveContainer>
        </section>

        <section className="panel glass-panel">
          <div className="panel-heading"><h2>Presupuesto vs real</h2><span>Resumen</span></div>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={month.charts.expenseBreakdown} barGap={12}>
              <defs>
                <linearGradient id="budgetBar" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#60a5fa" />
                  <stop offset="100%" stopColor="#1d4ed8" />
                </linearGradient>
                <linearGradient id="realBar" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#2dd4bf" />
                  <stop offset="100%" stopColor="#0f766e" />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="4 6" stroke={CHART_GRID} vertical={false} />
              <XAxis dataKey="name" tick={{ fill: CHART_AXIS, fontSize: 12 }} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={(value) => `${Math.round(Number(value) / 1000000)}M`} tick={{ fill: CHART_AXIS, fontSize: 12 }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={tooltipStyle} formatter={(value: ValueType | undefined) => formatTooltipValue(value)} />
              <Legend wrapperStyle={{ color: "#cbd5e1", paddingTop: 12 }} />
              <Bar dataKey="budget" name="Presupuesto" fill="url(#budgetBar)" radius={[10, 10, 0, 0]} />
              <Bar dataKey="real" name="Real" fill="url(#realBar)" radius={[10, 10, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </section>

        <section className="panel glass-panel">
          <div className="panel-heading"><h2>Ultimas transacciones</h2><span>{month.tables.latestTransactions.length}</span></div>
          <div className="table compact">
            {month.tables.latestTransactions.map((item) => (
              <div className="table-row transaction-row" key={item.id}>
                <strong>{item.occurredAt}</strong>
                <span>{item.categoryName ?? "Sin categoria"}</span>
                <span>{item.description}</span>
                <strong>{money(item.totalAmount)}</strong>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function DonutCard({
  title,
  subtitle,
  centerLabel,
  centerValue,
  data
}: {
  title: string;
  subtitle: string;
  centerLabel: string;
  centerValue: string;
  data: Array<{ name: string; total: number; percentage: number; color: string }>;
}) {
  return (
    <div className="donut-card">
      <div className="subheading">
        <strong>{title}</strong>
        <span>{subtitle}</span>
      </div>
      <ResponsiveContainer width="100%" height={260}>
        <PieChart>
          <Pie data={data} dataKey="total" nameKey="name" innerRadius={58} outerRadius={94} paddingAngle={2} cornerRadius={8}>
            {data.map((entry) => (
              <Cell key={entry.name} fill={entry.color} stroke="#08101f" strokeWidth={3} />
            ))}
          </Pie>
          <Tooltip contentStyle={{ backgroundColor: "rgba(8, 15, 30, 0.94)", border: "1px solid rgba(67, 86, 128, 0.65)", borderRadius: "12px", color: "#e2e8f0", boxShadow: "0 18px 40px rgba(2, 8, 23, 0.42)" }} formatter={(value: ValueType | undefined, name: NameType | undefined) => [formatTooltipValue(value), name ?? "Valor"]} />
          <text x="50%" y="46%" textAnchor="middle" dominantBaseline="middle" className="donut-center-label">
            {centerLabel}
          </text>
          <text x="50%" y="56%" textAnchor="middle" dominantBaseline="middle" className="donut-center-value">
            {centerValue}
          </text>
        </PieChart>
      </ResponsiveContainer>
      <div className="donut-legend">
        {data.map((item) => (
          <div className="legend-row" key={item.name}>
            <span className="legend-name"><i className="swatch" style={{ background: item.color }} />{item.name}</span>
            <span>{item.percentage.toFixed(1)}%</span>
            <strong>{money(item.total)}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}
