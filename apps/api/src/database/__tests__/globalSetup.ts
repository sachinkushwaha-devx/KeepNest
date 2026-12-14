import { MongoMemoryServer } from "mongodb-memory-server";

let mongoServer: MongoMemoryServer | null = null;

/**
 * Vitest global setup (runs once, before any worker starts).
 *
 * Starts a single in-memory mongod for the whole test run and exposes its URI
 * through the MONGODB_URI environment variable, which child worker processes
 * inherit. Returns the global teardown that stops mongod once all tests finish.
 *
 * The MongoDB binary is downloaded once and cached on disk; subsequent runs
 * reuse the cache so setup time stays out of individual test execution.
 */
export default async function globalSetup(): Promise<() => Promise<void>> {
  mongoServer = await MongoMemoryServer.create();
  process.env["MONGODB_URI"] = mongoServer.getUri();

  return async function globalTeardown(): Promise<void> {
    if (mongoServer) {
      await mongoServer.stop().catch(() => {});
      mongoServer = null;
    }
    delete process.env["MONGODB_URI"];
  };
}
