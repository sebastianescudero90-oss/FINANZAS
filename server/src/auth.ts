import bcrypt from "bcryptjs";
import type { NextFunction, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "./config.js";
import { db } from "./db.js";
import { HttpError } from "./http.js";
import type { AuthedRequest, AuthUser } from "./types.js";

export function signToken(user: AuthUser) {
  return jwt.sign(user, config.jwtSecret, { expiresIn: "7d" });
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

export async function comparePassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

export function requireAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) {
    next(new HttpError(401, "Sesion requerida"));
    return;
  }

  try {
    const payload = jwt.verify(token, config.jwtSecret) as AuthUser;
    const user = db
      .prepare("SELECT id, name, email FROM users WHERE id = ?")
      .get(payload.id) as AuthUser | undefined;

    if (!user) {
      next(new HttpError(401, "Usuario no encontrado"));
      return;
    }

    req.user = user;
    next();
  } catch {
    next(new HttpError(401, "Token invalido o expirado"));
  }
}

export function localSession(req: AuthedRequest, _res: Response, next: NextFunction) {
  const email = "local@finanzas.app";
  let user = db
    .prepare("SELECT id, name, email FROM users WHERE email = ?")
    .get(email) as AuthUser | undefined;

  if (!user) {
    const result = db
      .prepare("INSERT INTO users (name, email, password_hash, currency) VALUES (?, ?, ?, ?)")
      .run("Usuario Local", email, "local-no-password", "COP");
    user = { id: Number(result.lastInsertRowid), name: "Usuario Local", email };
  }

  req.user = user;
  next();
}
