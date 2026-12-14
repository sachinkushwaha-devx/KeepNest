import { defineConfig } from "vitest/config";

export default defineConfig({
  globalSetup: ["./src/database/__tests__/globalSetup.ts"],
  test: {
    globals: true,
    environment: "node",
    include: ["src/**/*.test.ts"],
    setupFiles: ["./src/database/__tests__/setup.ts"],
    testTimeout: 30000,
    hookTimeout: 30000,
    maxWorkers: 1,
    pool: "forks",
  },
});