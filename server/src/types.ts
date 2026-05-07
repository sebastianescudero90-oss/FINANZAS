import type { Request } from "express";

export type TransactionType = "income" | "expense" | "transfer" | "debt_payment" | "saving";

export type AuthUser = {
  id: number;
  email: string;
  name: string;
};

export type AuthedRequest = Request & {
  user?: AuthUser;
};
