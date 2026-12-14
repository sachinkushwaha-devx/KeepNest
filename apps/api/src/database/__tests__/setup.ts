import mongoose from "mongoose";

/**
 * Connects Mongoose to the in-memory MongoDB started by globalSetup.
 * Idempotent: safe to call from every test file's beforeAll.
 */
export async function setupDatabase(): Promise<void> {
  const uri = process.env["MONGODB_URI"];
  if (!uri) {
    throw new Error(
      "MONGODB_URI is not set. Ensure the globalSetup lifecycle ran before tests.",
    );
  }

  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(uri, {
      bufferCommands: false,
      serverSelectionTimeoutMS: 10000,
      family: 4,
    });
  }
}

/**
 * Drops the test database and disconnects Mongoose after each test file.
 * Keeps files isolated: each file starts from an empty database.
 */
export async function teardownDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.dropDatabase().catch(() => {});
    await mongoose.connection.close().catch(() => {});
  }
}

/**
 * Clears every collection before each test for within-file isolation.
 */
export async function clearDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    const collections = mongoose.connection.collections;
    for (const key of Object.keys(collections)) {
      await collections[key].deleteMany({});
    }
  }
}
