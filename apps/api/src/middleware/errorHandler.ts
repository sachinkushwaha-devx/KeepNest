import { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { createAuthError } from "../modules/auth/auth.types";
import { Types } from "mongoose";

export interface AuthError extends Error {
  statusCode: number;
  code: string;
}

/**
 * Centralized error handler that maps known error types to appropriate HTTP status codes:
 * - Zod validation errors → 400
 * - Auth errors (createAuthError) → their statusCode (typically 401/403/409)
 * - Missing authentication → 401
 * - Forbidden operations → 403
 * - Missing resources → 404
 * - Unexpected errors → 500 without leaking internal details
 */
export function errorHandler(
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  // Handle auth errors from createAuthError
    if (
      (err as any).statusCode !== undefined &&
      typeof (err as any).statusCode === "number" &&
      (err as any).code !== undefined
    ) {
    const authErr = err as AuthError;
    console.error(`Error [${authErr.code ?? "UNKNOWN"}]:`, err.message);
    res.status(authErr.statusCode).json({ error: authErr.code, message: authErr.message });
    return;
  }

  // Handle Zod validation errors
  if (err instanceof z.ZodError) {
    console.error("Validation error:", err.message);
    res.status(400).json({ error: "VALIDATION_ERROR", message: "Invalid input" });
    return;
  }

    // Handle Mongoose ValidationError
    if (err.name === "ValidationError") {
      console.error("Validation error:", err.message);
      const zodErr = new Error("Validation failed") as z.ZodError;
      zodErr.name = "ZodError";
      zodErr.issues = (err as any).issues || [{ path: "", message: err.message }];
      res.status(400).json({ error: "VALIDATION_ERROR", message: "Invalid input" });
      return;
    }

  // Handle generic auth errors (missing/invalid token)
  if (err.message?.includes("No access token") || err.message?.includes("Invalid access token")) {
    console.error("Auth error:", err.message);
    res.status(401).json({ error: "INVALID_ACCESS_TOKEN", message: err.message });
    return;
  }

  // Handle 404 Not Found
  if (err.message?.includes("not found")) {
    console.error("Not found error:", err.message);
    res.status(404).json({ error: "NOT_FOUND", message: err.message });
    return;
  }

  // Handle 403 Forbidden
  if (err.message?.includes("access denied") || err.message?.includes("ORIGIN_NOT_ALLOWED")) {
    console.error("Forbidden error:", err.message);
    res.status(403).json({ error: "FORBIDDEN", message: err.message });
    return;
  }

  // Default: unexpected error - log internally, return generic message
  console.error("Unhandled error:", err.message);
  res.status(500).json({ error: "INTERNAL_SERVER_ERROR", message: "Internal Server Error" });
}