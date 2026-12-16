import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { User } from "../models/User";
import { Collection } from "../models/Collection";
import { SavedItem } from "../models/SavedItem";
import { Integration } from "../models/Integration";
import { SyncEvent } from "../models/SyncEvent";
import { Session } from "../models/Session";
import { RefreshTokenRecovery } from "../models/RefreshTokenRecovery";

let mongoServer: MongoMemoryServer | null = null;

/**
 * Connects Mongoose to an in-memory MongoDB started by MongoMemoryServer.
 *
 * The MongoDB binary is downloaded once and cached on disk; subsequent calls
 * reuse the cache so no re-download happens per test file. A module-level
 * singleton keeps one mongod alive per worker process for the duration of the
 * test file, then teardownDatabase() stops it and disconnects Mongoose.
 *
 * All model indexes (including unique constraints) are built and awaited here
 * so tests that rely on uniqueness (e.g. unique email, user+platform, eventId)
 * are deterministic rather than racing against async index creation.
 */
export async function setupDatabase(): Promise<void> {
  let retries = 3;
  while (retries > 0) {
    try {
      if (!mongoServer) {
        mongoServer = await MongoMemoryServer.create();
      }
      const uri = mongoServer.getUri();
      if (mongoose.connection.readyState === 0) {
        await mongoose.connect(uri, {
          bufferCommands: false,
          serverSelectionTimeoutMS: 10000,
          family: 4,
        });
      }
      await Promise.all([
        User.init(),
        Collection.init(),
        SavedItem.init(),
        Integration.init(),
        SyncEvent.init(),
        Session.init(),
        RefreshTokenRecovery.init(),
      ]);
      return;
    } catch (err) {
      retries--;
      if (retries === 0) throw err;
      if (mongoServer) {
        await mongoServer.stop().catch(() => {});
        mongoServer = null;
      }
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }
}

/**
 * Drops the test database, disconnects Mongoose, and stops the in-memory
 * mongod after each test file. Guarantees proper shutdown (no orphaned
 * mongod processes) and isolation: each file starts from an empty database.
 */
export async function teardownDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.dropDatabase().catch(() => {});
    await mongoose.connection.close().catch(() => {});
  }
  if (mongoServer) {
    await mongoServer.stop().catch(() => {});
    mongoServer = null;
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
