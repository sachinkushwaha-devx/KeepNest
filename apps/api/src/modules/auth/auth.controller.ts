import { Request, Response, NextFunction } from "express";
import crypto from "crypto";
import { User, Session } from "../../database";
import {
  hashPassword,
  comparePassword,
} from "./password.service";
import { signAccessToken } from "./token.service";
import {
  generateRefreshToken,
  hashRefreshToken,
  rotateRefreshToken,
  recoverRefreshToken,
} from "./refresh-token.service";
import { config } from "../../config";
import { createAuthError } from "./auth.types";
import { registerSchema, loginSchema } from "./auth.validation";

function setRefreshTokenCookie(res: Response, token: string): void {
  const maxAge = config.refreshTokenTtlDays * 86400 * 1000;
  res.cookie("refreshToken", token, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
    path: "/api/v1/auth",
    domain: config.cookieDomain,
    maxAge,
  });
}

function setCsrfTokenCookie(res: Response, token: string): void {
  const maxAge = config.refreshTokenTtlDays * 86400 * 1000;
  res.cookie("csrfToken", token, {
    httpOnly: false,
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
    path: "/",
    domain: config.cookieDomain,
    maxAge,
  });
}

function clearAuthCookies(res: Response): void {
  res.clearCookie("refreshToken", {
    path: "/api/v1/auth",
    domain: config.cookieDomain,
    sameSite: config.cookieSameSite,
    secure: config.cookieSecure,
  });
  res.clearCookie("csrfToken", {
    path: "/",
    domain: config.cookieDomain,
    sameSite: config.cookieSameSite,
    secure: config.cookieSecure,
  });
}

export async function register(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const input = registerSchema.parse(req.body);

    const existing = await User.findOne({
      email: input.email.toLowerCase().trim(),
    });
    if (existing) {
      throw createAuthError(409, "EMAIL_ALREADY_EXISTS", "Email already exists");
    }

    const passwordHash = await hashPassword(input.password);
    const user = await User.create({
      name: input.name,
      email: input.email.toLowerCase().trim(),
      passwordHash,
    });

    const familyId = crypto.randomUUID();
    const opaqueToken = generateRefreshToken();
    const refreshTokenHash = await hashRefreshToken(opaqueToken);

    const session = new Session({
      userId: user._id,
      familyId,
      refreshTokenHash,
      expiresAt: new Date(Date.now() + config.refreshTokenTtlDays * 86400000),
      purgeAt: new Date(Date.now() + (config.refreshTokenTtlDays + 30) * 86400000),
      revoked: false,
    });
    await session.save();

    const accessToken = await signAccessToken(user._id.toString(), crypto.randomUUID());
    const csrfToken = crypto.randomBytes(32).toString("base64url");
    await Session.findByIdAndUpdate(session._id, {
      csrfTokenHash: await hashRefreshToken(csrfToken),
    });

    setRefreshTokenCookie(res, opaqueToken);
    setCsrfTokenCookie(res, csrfToken);

    res.status(201).json({
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        createdAt: user.createdAt,
      },
      accessToken,
    });
  } catch (err) {
    next(err);
  }
}

export async function refresh(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const refreshToken = req.cookies["refreshToken"];
    if (!refreshToken) {
      throw createAuthError(401, "INVALID_SESSION", "No refresh token");
    }

    const refreshTokenHash = await hashRefreshToken(refreshToken);

    // Look up predecessor to get userId and familyId before rotation
    const predecessor = await Session.findOne({ refreshTokenHash });

    if (predecessor && !predecessor.revoked && predecessor.expiresAt > new Date()) {
      // Active token: rotate normally
      const result = await rotateRefreshToken(
        refreshTokenHash,
        predecessor.userId.toString(),
        predecessor.familyId
      );
      const accessToken = await signAccessToken(
        predecessor.userId.toString(),
        crypto.randomUUID()
      );
      setRefreshTokenCookie(res, result.opaqueToken);
      res.status(200).json({ accessToken });
      return;
    }

    if (predecessor && predecessor.revoked && predecessor.revokedReason === "rotation") {
      // Token was rotated: try recovery (lost-response case)
      const recovered = await recoverRefreshToken(refreshTokenHash);
      if (recovered) {
        const successor = await Session.findOne({
          refreshTokenHash: await hashRefreshToken(recovered.opaqueToken),
        });
        if (successor) {
          const accessToken = await signAccessToken(
            successor.userId.toString(),
            crypto.randomUUID()
          );
          setRefreshTokenCookie(res, recovered.opaqueToken);
          res.status(200).json({ accessToken });
          return;
        }
      }
      // No valid recovery: stale client or theft
      throw createAuthError(401, "INVALID_SESSION", "Session invalid");
    }

    throw createAuthError(401, "INVALID_SESSION", "Session invalid");
  } catch (err) {
    next(err);
  }
}

export async function logout(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const refreshToken = req.cookies["refreshToken"];
    if (!refreshToken) {
      throw createAuthError(401, "INVALID_SESSION", "No refresh token");
    }

    const refreshTokenHash = await hashRefreshToken(refreshToken);
    const session = await Session.findOneAndUpdate(
      { refreshTokenHash, revoked: false },
      { $set: { revoked: true, revokedReason: "logout", revokedAt: new Date() } }
    );

    if (!session) {
      throw createAuthError(401, "INVALID_SESSION", "Session not found");
    }

    clearAuthCookies(res);
    res.status(200).json({ message: "Logged out" });
  } catch (err) {
    next(err);
  }
}

export async function logoutAll(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers["authorization"];
    if (!authHeader?.startsWith("Bearer ")) {
      throw createAuthError(401, "INVALID_ACCESS_TOKEN", "No access token");
    }

    const token = authHeader.slice(7);
    const { verifyAccessToken } = await import("./token.service");
    const payload = await verifyAccessToken(token);

    await Session.updateMany(
      { userId: payload.sub, revoked: false },
      { $set: { revoked: true, revokedReason: "logout-all", revokedAt: new Date() } }
    );

    clearAuthCookies(res);
    res.status(200).json({ message: "All sessions revoked" });
  } catch (err) {
    next(err);
  }
}

export async function me(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers["authorization"];
    if (!authHeader?.startsWith("Bearer ")) {
      throw createAuthError(401, "INVALID_ACCESS_TOKEN", "No access token");
    }

    const token = authHeader.slice(7);
    const { verifyAccessToken } = await import("./token.service");
    const payload = await verifyAccessToken(token);

    const user = await User.findById(payload.sub);
    if (!user) {
      throw createAuthError(401, "INVALID_ACCESS_TOKEN", "User not found");
    }

    res.status(200).json({
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function login(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const input = loginSchema.parse(req.body);

    const user = await User.findOne({
      email: input.email.toLowerCase().trim(),
    });
    if (!user) {
      throw createAuthError(401, "INVALID_CREDENTIALS", "Invalid credentials");
    }

    const valid = await comparePassword(input.password, user.passwordHash);
    if (!valid) {
      throw createAuthError(401, "INVALID_CREDENTIALS", "Invalid credentials");
    }

    const familyId = crypto.randomUUID();
    const opaqueToken = generateRefreshToken();
    const refreshTokenHash = await hashRefreshToken(opaqueToken);

    const session = new Session({
      userId: user._id,
      familyId,
      refreshTokenHash,
      expiresAt: new Date(Date.now() + config.refreshTokenTtlDays * 86400000),
      purgeAt: new Date(Date.now() + (config.refreshTokenTtlDays + 30) * 86400000),
      revoked: false,
    });
    await session.save();

    const accessToken = await signAccessToken(user._id.toString(), crypto.randomUUID());
    const csrfToken = crypto.randomBytes(32).toString("base64url");
    await Session.findByIdAndUpdate(session._id, {
      csrfTokenHash: await hashRefreshToken(csrfToken),
    });

    setRefreshTokenCookie(res, opaqueToken);
    setCsrfTokenCookie(res, csrfToken);

    res.status(200).json({
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
      },
      accessToken,
    });
  } catch (err) {
    next(err);
  }
}