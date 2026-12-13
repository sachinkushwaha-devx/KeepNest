import express, { Application } from "express";
import { connectDatabase } from "./database/connection";
import { healthRouter } from "./routes/v1/health";

export async function createApp(): Promise<Application> {
  const app = express();

  app.use(express.json());

  // Initialize database connection
  await connectDatabase();

  // Health check route under /api/v1
  app.use("/api/v1", healthRouter);

  // 404 handler
  app.use((_req, res) => {
    res.status(404).json({ error: "Not Found" });
  });

  // Centralized error handler
  app.use(
    (err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      console.error("Unhandled error:", err.message);
      res.status(500).json({ error: "Internal Server Error" });
    }
  );

  return app;
}