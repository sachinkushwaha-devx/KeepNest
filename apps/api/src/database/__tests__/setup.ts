/* eslint-disable @typescript-eslint/no-explicit-any */
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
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

async function applyIndexes(model: any, indexDefs: { key: any; options: any; name?: string }[]): Promise<void> {
  for (const idx of indexDefs) {
    if (idx.options?.ttlGated) continue;
    try {
      const createOptions: { name?: string; [key: string]: any } = { ...idx.options };
      if (idx.name) createOptions.name = idx.name;
      await model.createIndex(idx.key, createOptions);
    } catch {}
  }
}

let mongoReplSet: MongoMemoryReplSet | null = null;
let mongooseConnection: mongoose.Mongoose | null = null;
let isConnecting = false;
let isConnected = false;

export async function setupDatabase(): Promise<void> {
  if (!mongoReplSet) {
    mongoReplSet = new MongoMemoryReplSet({ minCount: 3, maxCount: 3 });
    await mongoReplSet.start();
  }

  const uri = mongoReplSet.getUri();

  if (isConnected && mongooseConnection) return;
  if (isConnecting) {
    while (isConnecting) await new Promise(r => setTimeout(r, 100));
    if (isConnected && mongooseConnection) return;
    throw new Error("Database connection failed");
  }

  isConnecting = true;
  try {
    const maskedUri = uri.replace(/\/([^:]+):([^@]+)@/, "/***:***@");
    console.log(`[Database] Connecting to ${maskedUri}`);
    mongooseConnection = await mongoose.connect(uri, {
      autoIndex: false,
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
      family: 4,
    });
    isConnected = true;
    isConnecting = false;
    const db = mongooseConnection.connection;
    db.on("connected", () => console.log(`[Database] Connected to ${maskedUri}`));
    db.on("error", (err: Error) => console.error("[Database] Connection error:", err.message));
    db.on("disconnected", () => { isConnected = false; mongooseConnection = null; console.log("[Database] Disconnected"); });
    db.on("reconnected", () => { isConnected = true; console.log(`[Database] Reconnected to ${maskedUri}`); });
    console.log("[Database] Connection established");
    await Promise.all([
      applyIndexes(User, USER_INDEXES),
      applyIndexes(Collection, COLLECTION_INDEXES),
      applyIndexes(SavedItem, SAVEDITEM_INDEXES),
      applyIndexes(Integration, INTEGRATION_INDEXES),
      applyIndexes(SyncEvent, SYNCEVENT_INDEXES),
      applyIndexes(Session, SESSION_INDEXES),
      applyIndexes(RefreshTokenRecovery, REFRECOVERY_INDEXES),
    ]);
  } catch (err) {
    isConnecting = false;
    isConnected = false;
    console.error("[Database] Failed to connect:", err instanceof Error ? err.message : err);
    throw err;
  }
}

export async function teardownDatabase(): Promise<void> {
  if (!isConnected || !mongooseConnection) return;
  try {
    await mongooseConnection.connection.dropDatabase().catch(() => {});
    await mongooseConnection.connection.close().catch(() => {});
    isConnected = false;
    mongooseConnection = null;
    console.log("[Database] Connection closed gracefully");
  } catch (err) {
    console.error("[Database] Error during disconnection:", err instanceof Error ? err.message : err);
    throw err;
  }
}

export async function stopReplicaSet(): Promise<void> {
  if (mongoReplSet) {
    await mongoReplSet.stop();
    mongoReplSet = null;
  }
  if (mongooseConnection) {
    await mongooseConnection.connection.close().catch(() => {});
    mongooseConnection = null;
  }
}

export async function clearDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    const collections = mongoose.connection.collections;
    for (const key of Object.keys(collections)) {
      await collections[key].deleteMany({});
    }
  }
}