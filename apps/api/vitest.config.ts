import { defineConfig } from "vitest/config";

export default defineConfig({
  mode: "test",
  test: {
    globals: true,
    environment: "node",
    env: {
      DATABASE_URL: "mongodb://127.0.0.1:27017/test",
      JWT_SECRET: "test-jwt-secret-32-bytes-exactly-minimum",
      RECOVERY_ENCRYPTION_KEY: "0000000000000000000000000000000000000000000000000000000000000000",
      FRONTEND_URL: "http://localhost:5173",
    },
    include: ["src/**/*.test.ts"],
    setupFiles: ["./src/database/__tests__/setup.ts"],
    testTimeout: 30000,
    hookTimeout: 30000,
    maxWorkers: 1,
    pool: "forks",
  },
});