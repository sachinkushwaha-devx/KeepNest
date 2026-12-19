import { MongoMemoryServer } from "mongodb-memory-server";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-32-bytes-exactly-minimum";
process.env.FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:5173";
process.env.RECOVERY_ENCRYPTION_KEY = process.env.RECOVERY_ENCRYPTION_KEY || "0000000000000000000000000000000000000000000000000000000000000000";
/* eslint-disable @typescript-eslint/no-explicit-any */