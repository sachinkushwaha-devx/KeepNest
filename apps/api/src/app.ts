import express, { Application } from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { healthRouter } from "./routes/v1/health";
import { authRouter } from "./routes/v1";
import { collectionsRouter } from "./modules/collections/collections.router";
import { savedItemsRouter } from "./modules/saved-items/saved-items.router";
import { authMiddleware } from "./middleware/auth.middleware";
import { errorHandler } from "./middleware/errorHandler";
import { config } from "./config";

export function createApp(): Application {
  const app = express();

  app.use(express.json());
  app.use(cookieParser());

  // CORS: explicit origins only, never wildcard with credentials
  app.use(cors({
    origin: config.corsOrigins,
    credentials: true,
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-CSRF-Token"],
  }));

  // Global rate limiter (applied to all routes; auth routes may override)
  app.use(rateLimit({
    windowMs: 60000,
    max: 100,
    standardHeaders: true,
    legacyHeaders: false,
  }));

  // Health check route under /api/v1
  app.use("/api/v1", healthRouter);

  // Auth routes under /api/v1/auth
  app.use("/api/v1/auth", authRouter);

  // Collections routes under /api/v1/collections - all require authentication
  app.use("/api/v1/collections", authMiddleware, collectionsRouter);

  // Saved items routes under /api/v1/saved-items - all require authentication
  app.use("/api/v1/saved-items", authMiddleware, savedItemsRouter);

  // 404 handler
  app.use((_req, res) => {
    res.status(404).json({ error: "Not Found" });
  });

  // Centralized error handler - must be registered after all other middleware
  app.use(errorHandler);

  return app;
}