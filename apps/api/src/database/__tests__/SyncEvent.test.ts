/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import mongoose from "mongoose";
import { User } from "../models/User";
import { SyncEvent } from "../models/SyncEvent";
import type { SyncEventDocument } from "../models/SyncEvent";
import { setupDatabase, teardownDatabase, clearDatabase } from "./setup";

describe("SyncEvent Model", () => {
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

  it("should create a sync event with required fields", async () => {
    const event = (await SyncEvent.create({
      userId: testUser,
      eventId: "evt_001",
      eventType: "item_saved",
    })) as unknown as SyncEventDocument;

    expect(event.id).toBeDefined();
    expect(event.userId.toString()).toBe(testUser.toString());
    expect(event.eventId).toBe("evt_001");
    expect(event.eventType).toBe("item_saved");
    expect(event.status).toBe("pending");
    expect(event.attempts).toBe(0);
    expect(event.createdAt).toBeInstanceOf(Date);
    expect(event.processedAt).toBeUndefined();
  });

  it("should require userId", async () => {
    await expect(
      SyncEvent.create({
        eventId: "evt_no_user",
        eventType: "test",
      } as any)
    ).rejects.toThrow();
  });

  it("should require eventId", async () => {
    await expect(
      SyncEvent.create({
        userId: testUser,
        eventId: "",
        eventType: "test",
      } as any)
    ).rejects.toThrow();
  });

  it("should require eventType", async () => {
    await expect(
      SyncEvent.create({
        userId: testUser,
        eventId: "evt_no_type",
        eventType: "",
      } as any)
    ).rejects.toThrow();
  });

  it("should enforce unique eventId for idempotency", async () => {
    await SyncEvent.create({
      userId: testUser,
      eventId: "evt_unique",
      eventType: "test",
    });

    await expect(
      SyncEvent.create({
        userId: testUser,
        eventId: "evt_unique",
        eventType: "test_duplicate",
      })
    ).rejects.toThrow();
  });

  it("should support all sync event statuses", async () => {
    const statuses: string[] = ["pending", "processed", "failed"];

    for (const status of statuses) {
      const event = (await SyncEvent.create({
        userId: testUser,
        eventId: `evt_${status}`,
        eventType: "test",
        status: status as any,
      })) as unknown as SyncEventDocument;
      expect(event.status).toBe(status);
    }
  });

  it("should track attempts and processedAt", async () => {
    const now = new Date();
    const event = (await SyncEvent.create({
      userId: testUser,
      eventId: "evt_attempts",
      eventType: "test",
      status: "failed",
      attempts: 3,
      processedAt: now,
    })) as unknown as SyncEventDocument;

    expect(event.attempts).toBe(3);
    expect(event.processedAt?.getTime()).toBe(now.getTime());
  });

  it("should enforce user ownership", async () => {
    const event = await SyncEvent.create({
      userId: testUser,
      eventId: "evt_owned",
      eventType: "test",
    });

    const found = await SyncEvent.findById(event._id);
    expect(found?.userId.toString()).toBe(testUser.toString());
  });
});