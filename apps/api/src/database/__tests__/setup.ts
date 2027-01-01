/* eslint-disable @typescript-eslint/no-explicit-any */
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { User } from "../models/User";
import { Collection } from "../models/Collection";
import { SavedItem } from "../models/SavedItem";
import { Integration } from "../models/Integration";
import { SyncEvent } from "../models/SyncEvent";
import { Session } from "../models/Session";
import { RefreshTokenRecovery } from "../models/RefreshTokenRecovery";
const USER_INDEXES = [{ key: { email: 1 }, options: { unique: true }, name: "idx_users_email_unique" }];
const COLLECTION_INDEXES = [{ key: { userId: 1, createdAt: -1 }, options: {} }, { key: { parentId: 1 }, options: {} }, { key: { userId: 1, parentId: 1 }, options: {} }];
const SAVEDITEM_INDEXES = [{ key: { userId: 1, capturedAt: -1 }, options: {} }, { key: { userId: 1, platform: 1 }, options: {} }, { key: { userId: 1, contentType: 1 }, options: {} }, { key: { userId: 1, tags: 1 }, options: {} }, { key: { collectionIds: 1 }, options: {} }];
const INTEGRATION_INDEXES = [{ key: { userId: 1 }, options: {} }, { key: { userId: 1, platform: 1 }, options: { unique: true }, name: "idx_integrations_userId_platform_unique" }];
const SYNCEVENT_INDEXES = [{ key: { userId: 1, createdAt: -1 }, options: {} }, { key: { eventId: 1 }, options: { unique: true }, name: "idx_syncEvents_eventId_unique" }, { key: { userId: 1, eventId: 1 }, options: {} }, { key: { status: 1, createdAt: 1 }, options: {} }];
const SESSION_INDEXES = [{ key: { userId: 1 }, options: {} }, { key: { familyId: 1 }, options: {} }, { key: { refreshTokenHash: 1 }, options: { unique: true }, name: "idx_sessions_refreshTokenHash_unique" }, { key: { rotatedFrom: 1 }, options: { unique: true, partialFilterExpression: { rotatedFrom: { $type: "string" } } }, name: "idx_sessions_rotatedFrom_unique_partial" }, { key: { expiresAt: 1 }, options: {} }];
const REFRECOVERY_INDEXES = [{ key: { sourceTokenHash: 1 }, options: { unique: true }, name: "idx_recovery_sourceTokenHash_unique" }, { key: { expiresAt: 1 }, options: { expireAfterSeconds: 0 } }];
async function createIndexes(model: any, indexDefs: { key: any; options: any; name?: string }[]): Promise<void> {
  for (const idx of indexDefs) {
    if (model.collection.name === "sessions" && idx.key?.purgeAt) continue;
    try {
      const createOptions: { [key: string]: any } = { ...idx.options };
      if (idx.name) createOptions.name = idx.name;
      await model.collection.createIndex(idx.key, createOptions);
    } catch (err) {
      console.error(`[Database] Failed to create index on ${model.collection.name}:`, err instanceof Error ? err.message : err);
      throw err;
    }
  }
}

let mongoServer: MongoMemoryServer | null = null;
let mongooseConnection: mongoose.Mongoose | null = null;
let isConnecting = false;
let isConnected = false;
export async function setupDatabase(): Promise<void> {
  if (!mongoServer) { mongoServer = new MongoMemoryServer(); await mongoServer.start(); }
  const uri = mongoServer.getUri(); if (isConnected && mongooseConnection) return; if (isConnecting) { while (isConnecting) await new Promise(r => setTimeout(r, 100)); if (isConnected && mongooseConnection) return; throw new Error("Database connection failed"); }
  isConnecting = true; try { const maskedUri = uri.replace(/([^:]+):([^@]+)@/, "/***:***@"); console.log(`[Database] Connecting to ${maskedUri}`); mongooseConnection = await mongoose.connect(uri, { autoIndex: false, serverSelectionTimeoutMS: 5000, socketTimeoutMS: 45000, family: 4 }); isConnected = true; isConnecting = false; const db = mongooseConnection.connection; db.on("connected", () => console.log(`[Database] Connected to ${maskedUri}`)); db.on("error", (err: Error) => console.error("[Database] Connection error:", err.message)); db.on("disconnected", () => { isConnected = false; mongooseConnection = null; console.log("[Database] Disconnected"); }); db.on("reconnected", () => { isConnected = true; console.log(`[Database] Reconnected to ${maskedUri}`); }); console.log("[Database] Connection established"); await Promise.all([ createIndexes(User, USER_INDEXES), createIndexes(Collection, COLLECTION_INDEXES), createIndexes(SavedItem, SAVEDITEM_INDEXES), createIndexes(Integration, INTEGRATION_INDEXES), createIndexes(SyncEvent, SYNCEVENT_INDEXES), createIndexes(Session, SESSION_INDEXES), createIndexes(RefreshTokenRecovery, REFRECOVERY_INDEXES) ]); } catch (err) { isConnecting = false; isConnected = false; console.error("[Database] Failed to connect:", err instanceof Error ? err.message : err); throw err; }
}
export async function teardownDatabase(): Promise<void> { if (!isConnected || !mongooseConnection) return; try { await mongooseConnection.connection.dropDatabase().catch(() => {}); await mongooseConnection.connection.close().catch(() => {}); isConnected = false; mongooseConnection = null; console.log("[Database] Connection closed gracefully"); } catch (err) { console.error("[Database] Error during disconnection:", err instanceof Error ? err.message : err); throw err; } }
export async function stopReplicaSet(): Promise<void> { if (mongoServer) { await mongoServer.stop(); mongoServer = null; } if (mongooseConnection) { await mongooseConnection.connection.close().catch(() => {}); mongooseConnection = null; } }
export async function clearDatabase(): Promise<void> { if (mongoose.connection.readyState !== 0) { const collections = mongoose.connection.collections; for (const key of Object.keys(collections)) { await collections[key].deleteMany({}); } } }