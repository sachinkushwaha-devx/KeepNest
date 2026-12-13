/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import mongoose from "mongoose";
import { User } from "../models/User";
import { Integration } from "../models/Integration";
import type { IntegrationDocument } from "../models/Integration";
import { setupDatabase, teardownDatabase, clearDatabase } from "./setup";

describe("Integration Model", () => {
  let testUser: mongoose.Types.ObjectId;

  beforeAll(async () => {
    await setupDatabase();
    const user = await User.create({
      name: "Owner",
      email: "owner@test.com",
      passwordHash: "hash",
    });
    testUser = user._id;
  });

  afterAll(async () => {
    await teardownDatabase();
  });

  beforeEach(async () => {
    await clearDatabase();
  });

  it("should create an integration with required fields", async () => {
    const integration = (await Integration.create({
      userId: testUser,
      platform: "instagram",
    })) as unknown as IntegrationDocument;

    expect(integration.id).toBeDefined();
    expect(integration.userId.toString()).toBe(testUser.toString());
    expect(integration.platform).toBe("instagram");
    expect(integration.status).toBe("disconnected");
    expect(integration.permissions).toEqual([]);
    expect(integration.createdAt).toBeInstanceOf(Date);
  });

  it("should require userId", async () => {
    await expect(
      Integration.create({
        platform: "twitter",
      } as any)
    ).rejects.toThrow();
  });

  it("should require platform", async () => {
    await expect(
      Integration.create({
        userId: testUser,
        platform: "",
      } as any)
    ).rejects.toThrow();
  });

  it("should support all integration statuses", async () => {
    const statuses: string[] = ["disconnected", "pending", "connected", "error"];

    for (const status of statuses) {
      const integration = (await Integration.create({
        userId: testUser,
        platform: `platform_${status}`,
        status: status as any,
      })) as unknown as IntegrationDocument;
      expect(integration.status).toBe(status);
    }
  });

  it("should store permissions array", async () => {
    const integration = (await Integration.create({
      userId: testUser,
      platform: "twitter",
      permissions: ["read", "write"],
    })) as unknown as IntegrationDocument;

    expect(integration.permissions).toEqual(["read", "write"]);
  });

  it("should enforce unique user+platform combination", async () => {
    await Integration.create({
      userId: testUser,
      platform: "unique_platform",
    });

    await expect(
      Integration.create({
        userId: testUser,
        platform: "UNIQUE_PLATFORM",
      })
    ).rejects.toThrow();
  });

  it("should support optional connectedAt and lastSyncedAt", async () => {
    const now = new Date();
    const integration = (await Integration.create({
      userId: testUser,
      platform: "facebook",
      status: "connected",
      connectedAt: now,
      lastSyncedAt: now,
    })) as unknown as IntegrationDocument;

    expect(integration.connectedAt?.getTime()).toBe(now.getTime());
    expect(integration.lastSyncedAt?.getTime()).toBe(now.getTime());
  });
});