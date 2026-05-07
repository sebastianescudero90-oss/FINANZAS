import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { analyzeWorkbookFromFile } from "./excel.js";
const workbookPath = "C:/Users/sescudero/Downloads/PLANEADOR MENSUAL 2026.xlsx";
if (!existsSync(workbookPath)) {
    throw new Error(`No se encontro el archivo base en ${workbookPath}`);
}
const analysis = analyzeWorkbookFromFile(workbookPath);
const targetPath = resolve("docs/excel-analysis.json");
mkdirSync(dirname(targetPath), { recursive: true });
writeFileSync(targetPath, JSON.stringify(analysis, null, 2), "utf8");
console.log(`Analisis generado en ${targetPath}`);
