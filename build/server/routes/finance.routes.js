import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { asyncHandler, HttpError } from "../http.js";
import { copyMonthFromSource, createMonth, deleteById, deleteMonth, exportMonthWorkbook, exportTransactionsCsv, getAnnualSummary, getDashboardPayload, getMonthDetail, getMonthList, getSettingsData, importWorkbookBuffer, saveGoal, saveIncome, saveNamedBudgetRow, savePlannedPayment, saveTransaction, updateMonth, upsertCategory } from "../finance-db.js";
import { analyzeWorkbookFromBuffer } from "../excel.js";
const upload = multer({ storage: multer.memoryStorage() });
export const financeRouter = Router();
const idParam = z.object({ id: z.coerce.number().int().positive() });
financeRouter.get("/months", asyncHandler((_req, res) => {
    res.json(getMonthList());
}));
financeRouter.get("/months/:id", asyncHandler((req, res) => {
    const { id } = idParam.parse(req.params);
    res.json(getMonthDetail(id));
}));
financeRouter.post("/months", asyncHandler((req, res) => {
    const payload = z.object({
        year: z.number().int().min(2020).max(2100),
        monthNumber: z.number().int().min(1).max(12),
        name: z.string().min(2),
        periodStartDate: z.string().min(10),
        periodEndDate: z.string().min(10)
    }).refine((value) => value.periodEndDate >= value.periodStartDate, {
        message: "La fecha final no puede ser anterior a la fecha inicial",
        path: ["periodEndDate"]
    }).parse(req.body);
    res.status(201).json(createMonth(payload));
}));
financeRouter.put("/months/:id", asyncHandler((req, res) => {
    const { id } = idParam.parse(req.params);
    const payload = z.object({
        name: z.string().min(2),
        periodStartDate: z.string().min(10),
        periodEndDate: z.string().min(10)
    }).refine((value) => value.periodEndDate >= value.periodStartDate, {
        message: "La fecha final no puede ser anterior a la fecha inicial",
        path: ["periodEndDate"]
    }).parse(req.body);
    res.json(updateMonth({ id, ...payload }));
}));
financeRouter.delete("/months/:id", asyncHandler((req, res) => {
    const { id } = idParam.parse(req.params);
    deleteMonth(id);
    res.status(204).end();
}));
financeRouter.post("/months/:id/copy", asyncHandler((req, res) => {
    const { id } = idParam.parse(req.params);
    const payload = z.object({ sourceMonthId: z.number().int().positive() }).parse(req.body);
    res.json(copyMonthFromSource(payload.sourceMonthId, id));
}));
financeRouter.get("/dashboard/:id", asyncHandler((req, res) => {
    const { id } = idParam.parse(req.params);
    res.json(getDashboardPayload(id));
}));
financeRouter.get("/annual/:year", asyncHandler((req, res) => {
    const year = z.coerce.number().int().parse(req.params.year);
    res.json(getAnnualSummary(year));
}));
financeRouter.get("/settings", asyncHandler((_req, res) => {
    res.json(getSettingsData());
}));
financeRouter.post("/categories", asyncHandler((req, res) => {
    const payload = z.object({
        name: z.string().min(2),
        type: z.enum(["planned_payment", "monthly_budget", "saving", "debt", "income", "uncategorized"]),
        color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
        isRecurrent: z.boolean().default(false)
    }).parse(req.body);
    res.status(201).json({ id: upsertCategory(payload) });
}));
financeRouter.post("/goals", asyncHandler((req, res) => {
    const payload = z.object({
        id: z.number().int().positive().optional(),
        name: z.string().min(2),
        targetAmount: z.number().positive(),
        currentAmount: z.number().nonnegative(),
        targetDate: z.string().nullable(),
        status: z.string().default("active")
    }).parse(req.body);
    res.status(201).json({ id: saveGoal(payload) });
}));
financeRouter.post("/income-items", asyncHandler((req, res) => {
    const payload = z.object({
        id: z.number().int().positive().optional(),
        monthId: z.number().int().positive(),
        name: z.string().min(2),
        incomeDate: z.string().nullable(),
        expectedAmount: z.number().nonnegative(),
        realAmount: z.number().nonnegative(),
        financialMonthStart: z.string().nullable()
    }).parse(req.body);
    res.status(201).json({ id: saveIncome(payload) });
}));
financeRouter.post("/planned-payments", asyncHandler((req, res) => {
    const payload = z.object({
        id: z.number().int().positive().optional(),
        monthId: z.number().int().positive(),
        categoryName: z.string().min(2),
        scheduledDate: z.string().nullable(),
        budgetAmount: z.number().nonnegative(),
        completed: z.boolean().default(false)
    }).parse(req.body);
    res.status(201).json({ id: savePlannedPayment(payload) });
}));
for (const table of ["monthly_budget_items", "savings_items", "debt_items"]) {
    financeRouter.post(`/${table}`, asyncHandler((req, res) => {
        const payload = z.object({
            id: z.number().int().positive().optional(),
            monthId: z.number().int().positive(),
            categoryName: z.string().min(2),
            budgetAmount: z.number().nonnegative()
        }).parse(req.body);
        res.status(201).json({ id: saveNamedBudgetRow(table, payload) });
    }));
}
financeRouter.post("/transactions", asyncHandler((req, res) => {
    const payload = z.object({
        id: z.number().int().positive().optional(),
        monthId: z.number().int().positive(),
        occurredAt: z.string().min(10),
        totalAmount: z.number().refine((value) => value >= 0, "No se permiten montos negativos salvo ajustes futuros"),
        categoryName: z.string().nullable(),
        description: z.string().nullable()
    }).parse(req.body);
    res.status(201).json({ id: saveTransaction(payload) });
}));
financeRouter.delete("/:table/:id", asyncHandler((req, res) => {
    const { id } = idParam.parse(req.params);
    const table = String(req.params.table);
    const allowed = ["income_items", "planned_payments", "monthly_budget_items", "savings_items", "debt_items", "transactions", "financial_goals"];
    if (!allowed.includes(table))
        throw new HttpError(400, "Tabla no permitida");
    deleteById(table, id);
    res.status(204).end();
}));
financeRouter.post("/excel/analyze", upload.single("file"), asyncHandler((req, res) => {
    if (!req.file)
        throw new HttpError(400, "Archivo requerido");
    res.json(analyzeWorkbookFromBuffer(req.file.buffer, req.file.originalname));
}));
financeRouter.post("/excel/import", upload.single("file"), asyncHandler((req, res) => {
    if (!req.file)
        throw new HttpError(400, "Archivo requerido");
    res.json(importWorkbookBuffer(req.file.buffer));
}));
financeRouter.get("/export/:id.xlsx", asyncHandler((req, res) => {
    const { id } = idParam.parse(req.params);
    const buffer = exportMonthWorkbook(id);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename=mes-${id}.xlsx`);
    res.send(Buffer.from(buffer));
}));
financeRouter.get("/export/:id.csv", asyncHandler((req, res) => {
    const { id } = idParam.parse(req.params);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename=transacciones-${id}.csv`);
    res.send(exportTransactionsCsv(id));
}));
