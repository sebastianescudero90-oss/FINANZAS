import { addDays, format, subMonths } from "date-fns";
import { hashPassword } from "./auth.js";
import { db, migrate } from "./db.js";

migrate();

const email = "demo@finanzas.local";
const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email) as { id: number } | undefined;

if (existing) {
  console.log("Seed demo ya existe. Usuario: demo@finanzas.local / demo12345");
  process.exit(0);
}

const passwordHash = await hashPassword("demo12345");
const userResult = db.prepare("INSERT INTO users (name, email, password_hash, currency) VALUES (?, ?, ?, ?)").run("Sebastian Demo", email, passwordHash, "COP");
const userId = Number(userResult.lastInsertRowid);

const accountId = Number(db.prepare("INSERT INTO accounts (user_id, name, type, initial_balance) VALUES (?, ?, ?, ?)").run(userId, "Cuenta principal", "checking", 3200000).lastInsertRowid);

const categories = [
  ["Salario", "income", "#0f766e"],
  ["Freelance", "income", "#0891b2"],
  ["Arriendo", "expense", "#dc2626"],
  ["Mercado", "expense", "#ea580c"],
  ["Transporte", "expense", "#7c3aed"],
  ["Entretenimiento", "expense", "#db2777"],
  ["Salud", "expense", "#16a34a"],
  ["Ahorro inversion", "saving", "#2563eb"],
  ["Tarjeta de credito", "debt_payment", "#475569"]
] as const;

const categoryIds = new Map<string, number>();
for (const [name, type, color] of categories) {
  const result = db.prepare("INSERT INTO categories (user_id, name, type, color) VALUES (?, ?, ?, ?)").run(userId, name, type, color);
  categoryIds.set(name, Number(result.lastInsertRowid));
}

function catId(name: string) {
  const id = categoryIds.get(name);
  if (!id) throw new Error(`Categoria seed no encontrada: ${name}`);
  return id;
}

const today = new Date();
const transactions = [
  ["income", 6500000, "Salario", "Nomina mensual", true, 1],
  ["expense", 1800000, "Arriendo", "Arriendo apartamento", true, 2],
  ["expense", 920000, "Mercado", "Compras del mes", true, 4],
  ["expense", 260000, "Transporte", "Transporte recurrente", true, 5],
  ["saving", 700000, "Ahorro inversion", "Aporte automatico", true, 6],
  ["debt_payment", 480000, "Tarjeta de credito", "Pago cuota tarjeta", true, 8]
] as const;

for (let monthOffset = 5; monthOffset >= 0; monthOffset--) {
  const base = subMonths(today, monthOffset);
  for (const [type, amount, category, description, recurring, day] of transactions) {
    db.prepare(`
      INSERT INTO transactions (user_id, account_id, category_id, type, amount, occurred_at, description, payment_method, is_recurring)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(userId, accountId, catId(category), type, amount + Math.round(Math.random() * 160000 - 60000), format(addDays(base, day), "yyyy-MM-dd"), description, "transfer", recurring ? 1 : 0);
  }
}

db.prepare("INSERT INTO transactions (user_id, account_id, category_id, type, amount, occurred_at, description, payment_method, is_recurring) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(userId, accountId, catId("Entretenimiento"), "expense", 420000, format(today, "yyyy-MM-dd"), "Restaurantes y salidas", "card", 0);
db.prepare("INSERT INTO transactions (user_id, account_id, category_id, type, amount, occurred_at, description, payment_method, is_recurring) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(userId, accountId, catId("Freelance"), "income", 1200000, format(today, "yyyy-MM-dd"), "Proyecto freelance", "transfer", 0);

const month = format(today, "yyyy-MM");
for (const [category, amount] of [["Mercado", 850000], ["Transporte", 300000], ["Entretenimiento", 350000], ["Salud", 250000]] as const) {
  db.prepare("INSERT INTO budgets (user_id, category_id, month, amount) VALUES (?, ?, ?, ?)").run(userId, catId(category), month, amount);
}

db.prepare("INSERT INTO savings_goals (user_id, name, target_amount, current_amount, target_date) VALUES (?, ?, ?, ?, ?)").run(userId, "Fondo de emergencia", 12000000, 4600000, format(addDays(today, 210), "yyyy-MM-dd"));
db.prepare("INSERT INTO savings_goals (user_id, name, target_amount, current_amount, target_date) VALUES (?, ?, ?, ?, ?)").run(userId, "Viaje", 6000000, 1800000, format(addDays(today, 140), "yyyy-MM-dd"));
db.prepare("INSERT INTO debts (user_id, name, balance, interest_rate, monthly_payment, due_day) VALUES (?, ?, ?, ?, ?, ?)").run(userId, "Tarjeta de credito", 3900000, 28.5, 480000, Math.min(today.getDate() + 4, 28));

console.log("Seed listo. Usuario: demo@finanzas.local / demo12345");
