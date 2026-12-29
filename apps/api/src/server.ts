import { createApp } from "./app";
import { connectDatabase, disconnectDatabase } from "./database/connection";
import { runPurgeAtMigration } from "./database/migrations";
import type { Application } from "express";

const PORT = parseInt(process.env["PORT"] || "3000", 10);

let app: Application | null = null;
let server: ReturnType<Application["listen"]> | null = null;

async function startServer() {
  // Connect to database before starting the HTTP server
  await connectDatabase();

  // Provision Session TTL index during production startup
  // The migration pipeline ensures data integrity before enabling TTL cleanup
  await runPurgeAtMigration();

  app = createApp();

  server = app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

startServer().catch((err: Error) => {
  console.error("Failed to start server:", err.message);
  process.exit(1);
});

// Graceful shutdown on process signals
async function shutdown(signal: string) {
  console.log(`[Server] Received ${signal}, shutting down gracefully...`);

  if (server) {
    server.close(() => {
      console.log("[Server] HTTP server closed");
    });
  }

  try {
    await disconnectDatabase();
    console.log("[Server] Database connection closed");
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[Server] Error closing database:", message);
  }

  process.exit(0);
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

// Handle uncaught exceptions
process.on("uncaughtException", (err: Error) => {
  console.error("[Server] Uncaught exception:", err.message);
  shutdown("uncaughtException").catch(() => process.exit(1));
});

process.on("unhandledRejection", (reason: unknown) => {
  console.error("[Server] Unhandled rejection:", reason);
  shutdown("unhandledRejection").catch(() => process.exit(1));
});