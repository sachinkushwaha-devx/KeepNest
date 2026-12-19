import mongoose from "mongoose";
import { config } from "../config";

function maskConnectionUri(uri: string): string {
  // Mask credentials in connection string for safe logging
  const uriWithoutCredentials = uri.replace(/\/([^:]+):([^@]+)@/, "/***:***@");
  return uriWithoutCredentials;
}

let mongooseConnection: mongoose.Mongoose | null = null;
let isConnecting = false;
let isConnected = false;

export async function connectDatabase(): Promise<void> {
  if (isConnected && mongooseConnection) {
    return;
  }

  if (isConnecting) {
    // Wait for in-flight connection to complete
    while (isConnecting) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (isConnected && mongooseConnection) {
      return;
    }
    throw new Error("Database connection failed");
  }

  isConnecting = true;

  try {
    const uri = config.databaseUrl;
    const maskedUri = maskConnectionUri(uri);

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

    db.on("connected", () => {
      console.log(`[Database] Connected to ${maskedUri}`);
    });

    db.on("error", (err: Error) => {
      console.error("[Database] Connection error:", err.message);
    });

    db.on("disconnected", () => {
      console.log("[Database] Disconnected");
      isConnected = false;
      mongooseConnection = null;
    });

    db.on("reconnected", () => {
      console.log(`[Database] Reconnected to ${maskedUri}`);
      isConnected = true;
    });

    console.log("[Database] Connection established");
  } catch (err: unknown) {
    isConnecting = false;
    isConnected = false;
    const message = err instanceof Error ? err.message : String(err);
    console.error("[Database] Failed to connect:", message);
    throw err;
  }
}

export async function disconnectDatabase(): Promise<void> {
  if (!isConnected || !mongooseConnection) {
    return;
  }

  try {
    await mongooseConnection.connection.close();
    isConnected = false;
    mongooseConnection = null;
    console.log("[Database] Connection closed gracefully");
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[Database] Error during disconnection:", message);
    throw err;
  }
}

export function getMongoose(): typeof mongoose {
  return mongoose;
}

export function isDatabaseConnected(): boolean {
  return isConnected;
}