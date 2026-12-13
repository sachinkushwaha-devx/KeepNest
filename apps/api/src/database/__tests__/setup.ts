import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";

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

export async function teardownDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.dropDatabase().catch(() => {});
    await mongoose.connection.close().catch(() => {});
  }
  // Do not stop mongoServer here; it will be cleaned up when the worker process exits
}

export async function clearDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    const collections = mongoose.connection.collections;
    for (const key of Object.keys(collections)) {
      await collections[key].deleteMany({});
    }
  }
}

export async function globalTeardown(): Promise<void> {
  if (mongoServer) {
    await mongoServer.stop().catch(() => {});
    mongoServer = null;
  }
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close().catch(() => {});
  }
}