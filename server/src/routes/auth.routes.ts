import { Router } from "express";
import { db } from "../db.js";
import { asyncHandler, HttpError } from "../http.js";
import { comparePassword, hashPassword, requireAuth, signToken } from "../auth.js";
import { loginSchema, registerSchema } from "../validation.js";
import type { AuthedRequest, AuthUser } from "../types.js";

export const authRouter = Router();

authRouter.post(
  "/register",
  asyncHandler(async (req, res) => {
    const payload = registerSchema.parse(req.body);
    const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(payload.email);
    if (existing) throw new HttpError(409, "El correo ya esta registrado");

    const passwordHash = await hashPassword(payload.password);
    const result = db
      .prepare("INSERT INTO users (name, email, password_hash, currency) VALUES (?, ?, ?, ?)")
      .run(payload.name, payload.email.toLowerCase(), passwordHash, payload.currency);

    const user: AuthUser = { id: Number(result.lastInsertRowid), name: payload.name, email: payload.email.toLowerCase() };
    res.status(201).json({ token: signToken(user), user });
  })
);

authRouter.post(
  "/login",
  asyncHandler(async (req, res) => {
    const payload = loginSchema.parse(req.body);
    const row = db
      .prepare("SELECT id, name, email, password_hash as passwordHash FROM users WHERE email = ?")
      .get(payload.email.toLowerCase()) as (AuthUser & { passwordHash: string }) | undefined;

    if (!row || !(await comparePassword(payload.password, row.passwordHash))) {
      throw new HttpError(401, "Credenciales invalidas");
    }

    const user: AuthUser = { id: row.id, name: row.name, email: row.email };
    res.json({ token: signToken(user), user });
  })
);

authRouter.get(
  "/me",
  requireAuth,
  asyncHandler((req: AuthedRequest, res) => {
    res.json({ user: req.user });
  })
);
