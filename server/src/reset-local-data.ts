import { db, migrate } from "./db.js";

migrate();

db.exec("PRAGMA foreign_keys = OFF;");
db.exec(`
  DELETE FROM transactions;
  DELETE FROM budgets;
  DELETE FROM savings_goals;
  DELETE FROM debts;
  DELETE FROM accounts;
  DELETE FROM categories;
  DELETE FROM users;
  DELETE FROM sqlite_sequence WHERE name IN ('transactions', 'budgets', 'savings_goals', 'debts', 'accounts', 'categories', 'users');
`);
db.exec("PRAGMA foreign_keys = ON;");

db.prepare("INSERT INTO users (name, email, password_hash, currency) VALUES (?, ?, ?, ?)")
  .run("Usuario Local", "local@finanzas.app", "local-no-password", "COP");

console.log("Datos financieros eliminados. La app quedo con usuario local sin login.");
