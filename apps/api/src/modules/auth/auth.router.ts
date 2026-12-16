import { Router } from "express";
import rateLimit from "express-rate-limit";
import {
  register,
  login,
  refresh,
  logout,
  logoutAll,
  me,
} from "./auth.controller";
import { originMiddleware, csrfMiddleware } from "./csrf.middleware";
import { config } from "../../config";

const router: Router = Router();

// Per-endpoint rate limiters for auth routes
const loginRateLimit = rateLimit({
  windowMs: config.rateLimitLoginWindowMs,
  max: config.rateLimitLoginMax,
  standardHeaders: true,
  legacyHeaders: false,
});

const registerRateLimit = rateLimit({
  windowMs: config.rateLimitRegisterWindowMs,
  max: config.rateLimitRegisterMax,
  standardHeaders: true,
  legacyHeaders: false,
});

const refreshRateLimit = rateLimit({
  windowMs: config.rateLimitRefreshWindowMs,
  max: config.rateLimitRefreshMax,
  standardHeaders: true,
  legacyHeaders: false,
});

// No CSRF on register/login (no session cookie yet). Origin validation applies.
router.post("/register", originMiddleware, registerRateLimit, register);
router.post("/login", originMiddleware, loginRateLimit, login);

// CSRF + Origin on refresh (cookie-authenticated state-changing)
router.post("/refresh", originMiddleware, csrfMiddleware, refreshRateLimit, refresh);

// CSRF + Origin on logout (cookie-authenticated state-changing)
router.post("/logout", originMiddleware, csrfMiddleware, logout);

// Origin only on logout-all (Bearer-authenticated, no CSRF needed)
router.post("/logout-all", originMiddleware, logoutAll);

// Origin only on me (Bearer-authenticated, no CSRF needed)
router.get("/me", originMiddleware, me);

export { router as authRouter };