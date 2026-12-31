import { Request, Response, NextFunction } from "express";
import { createAuthError } from "../modules/auth/auth.types";
import { verifyAccessToken } from "../modules/auth/token.service";

declare global {
  namespace Express {
    interface Request {
      user?: { id: string; name?: string; email?: string };
    }
  }
}

/**
 * Authentication middleware that reads Authorization: Bearer <accessToken>,
 * verifies the JWT asynchronously, and attaches the verified user ID to req.user.
 * Returns 401 for missing, malformed, invalid or expired tokens.
 */
export async function authMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers["authorization"];

    if (!authHeader?.startsWith("Bearer ")) {
      throw createAuthError(401, "INVALID_ACCESS_TOKEN", "No access token");
    }

    const token = authHeader.slice(7).trim();

    if (!token) {
      throw createAuthError(401, "INVALID_ACCESS_TOKEN", "No access token");
    }

    const payload = await verifyAccessToken(token);

    // Attach verified user to request
    req.user = {
      id: payload.sub,
    };

    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Optional authentication middleware - does not fail if no token provided.
 * Useful for routes that work both with and without auth.
 */
export async function optionalAuthMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers["authorization"];

    if (authHeader?.startsWith("Bearer ")) {
      const token = authHeader.slice(7).trim();
      if (token) {
        const payload = await verifyAccessToken(token);
        req.user = {
          id: payload.sub,
        };
      }
    }
    next();
  } catch (err) {
    // If token is invalid, continue without setting req.user
    // The route handler can decide how to handle unauthenticated access
    next();
  }
}