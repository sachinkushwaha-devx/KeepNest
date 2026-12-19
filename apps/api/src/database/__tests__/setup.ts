import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret";
process.env.FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:3000";
process.env.RECOVERY_ENCRYPTION_KEY = process.env.RECOVERY_ENCRYPTION_KEY || "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  USER_INDEXES,
  COLLECTION_INDEXES,
  SAVEDITEM_INDEXES,
  INTEGRATION_INDEXES,
  SYNCEVENT_INDEXES,
  SESSION_INDEXES,
  REFRECOVERY_INDEXES,
} from "../indexes";
import { User } from "../models/User";
import { Collection } from "../models/Collection";
import { SavedItem } from "../models/SavedItem";
import { Integration } from "../models/Integration";
import { SyncEvent } from "../models/SyncEvent";
import { Session } from "../models/Session";
import { RefreshTokenRecovery } from "../models/RefreshTokenRecovery";
/**
 * Applies index definitions from the shared index-definitions module to a model's schema.
 * For each index definition, creates the index using Mongoose's `createIndex`.
 * Index names are informational; structurally compatible indexes with different names
 * are accepted and logged.
 */
async function applyIndexes(model: any, indexDefs: { key: any; options: any; name?: string }[]): Promise<void> {
  for (const idx of indexDefs) {
    // Skip ttlGated indexes — these are exclusively created by the verified
    // Stage 2 provisioning path (provisionSessionTtl), never by normal setup.
    if (idx.options?.ttlGated) {
      continue;
    }
    try {
      const createOptions: { name?: string; [key: string]: any } = { ...idx.options };
      if (idx.name) {
        createOptions.name = idx.name;
      }
      await model.createIndex(idx.key, createOptions);
    } catch {
      // Index may already exist; ignore errors in the test environment.
      // The production provisioning script handles this with explicit structural compatibility checks.
    }
  }
}

/**
 * Connects Mongoose to an in-memory MongoDB started by MongoMemoryServer.
 * The MongoDB binary is downloaded once and cached on disk; subsequent calls
 * reuse the cache so no re-download happens per test file. A module-level
 * singleton keeps one mongod alive per worker process for the duration of the
 * test file, then teardownDatabase() stops it and disconnects Mongoose.
 *
 * All model indexes (including unique constraints) are built and awaited here
 * using the shared index definitions from `../database/indexes` so that test
 * indexes match production provisioning exactly. This eliminates drift between
 * the test environment and the authoritative index-definitions file.
 *
 * No backfill, no migration-state logic, no TTL gate in tests.
 */
let mongoServer: MongoMemoryServer | null = null;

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
        // Apply shared index definitions to each model
        applyIndexes(User, USER_INDEXES),
        applyIndexes(Collection, COLLECTION_INDEXES),
        applyIndexes(SavedItem, SAVEDITEM_INDEXES),
        applyIndexes(Integration, INTEGRATION_INDEXES),
        applyIndexes(SyncEvent, SYNCEVENT_INDEXES),
        applyIndexes(Session, SESSION_INDEXES),
        applyIndexes(RefreshTokenRecovery, REFRECOVERY_INDEXES),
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

/** Drops the test database, disconnects Mongoose, and stops the in-memory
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

/** Clears every collection before each test for within-file isolation. */
export async function clearDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    const collections = mongoose.connection.collections;
    for (const key of Object.keys(collections)) {
      await collections[key].deleteMany({});
    }
  }
}