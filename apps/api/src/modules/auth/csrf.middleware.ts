import { Request, Response, NextFunction } from "express";
import { Session } from "../../database";
import { config } from "../../config";
import { createAuthError } from "./auth.types";
import { hashRefreshToken } from "./refresh-token.service";

export async function csrfMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const csrfToken = req.headers["x-csrf-token"];
    const refreshToken = req.cookies["refreshToken"];

    if (!csrfToken) {
      throw createAuthError(403, "CSRF_INVALID", "CSRF token required");
    }

    if (typeof csrfToken !== "string") {
      throw createAuthError(403, "CSRF_INVALID", "CSRF token must be a string");
    }

    if (refreshToken) {
      const refreshTokenHash = await hashRefreshToken(refreshToken);
      const session = await Session.findOne({ refreshTokenHash });
      if (session && session.csrfTokenHash) {
        const tokenHash = await hashRefreshToken(csrfToken);
        if (tokenHash !== session.csrfTokenHash) {
          throw createAuthError(403, "CSRF_INVALID", "CSRF token mismatch");
        }
        next();
        return;
      }
    }

    throw createAuthError(403, "CSRF_INVALID", "No valid session for CSRF validation");
  } catch (err) {
    next(err);
  }
}

// Origin validation middleware for state-changing authentication endpoints
export function originMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const origin = req.headers["origin"];

  if (!origin) {
    next();
    return;
  }

  if (!config.corsOrigins.includes(origin)) {
    res.status(403).json({ error: "ORIGIN_NOT_ALLOWED" });
    return;
  }

  next();
}