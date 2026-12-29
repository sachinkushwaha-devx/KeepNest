import { Request, Response, NextFunction } from "express";

export function errorHandler(
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  const authErr = err as { statusCode?: number; code?: string; message: string };
  const statusCode = authErr.statusCode || 500;
  console.error(`Error [${authErr.code ?? "UNKNOWN"}]:`, err.message);
  res.status(statusCode).json({ error: authErr.code ?? "INTERNAL_SERVER_ERROR", message: statusCode < 500 ? err.message : "Internal Server Error" });
}