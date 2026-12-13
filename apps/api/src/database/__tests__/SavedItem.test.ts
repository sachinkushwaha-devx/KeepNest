/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import mongoose from "mongoose";
import { User } from "../models/User";
import { SavedItem } from "../models/SavedItem";
import type { SavedItemDocument } from "../models/SavedItem";
import { setupDatabase, teardownDatabase, clearDatabase } from "./setup";

describe("SavedItem Model", () => {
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

  it("should create a saved item with required fields", async () => {
    const item = (await SavedItem.create({
      userId: testUser,
      title: "Test Article",
      originalUrl: "https://example.com/article",
      platform: "web",
      contentType: "article",
      actionType: "save",
    })) as unknown as SavedItemDocument;

    expect(item.id).toBeDefined();
    expect(item.userId.toString()).toBe(testUser.toString());
    expect(item.title).toBe("Test Article");
    expect(item.originalUrl).toBe("https://example.com/article");
    expect(item.platform).toBe("web");
    expect(item.contentType).toBe("article");
    expect(item.actionType).toBe("save");
    expect(item.collectionIds).toEqual([]);
    expect(item.tags).toEqual([]);
    expect(item.captureMethod).toBe("manual");
    expect(item.capturedAt).toBeInstanceOf(Date);
    expect(item.metadata).toEqual({});
  });

  it("should require userId", async () => {
    await expect(
      SavedItem.create({
        title: "No User",
        originalUrl: "https://example.com",
        platform: "web",
        contentType: "article",
        actionType: "save",
      } as any)
    ).rejects.toThrow();
  });

  it("should require originalUrl", async () => {
    await expect(
      SavedItem.create({
        userId: testUser,
        title: "No URL",
        originalUrl: "",
        platform: "web",
        contentType: "article",
        actionType: "save",
      } as any)
    ).rejects.toThrow();
  });

  it("should validate URL format", async () => {
    await expect(
      SavedItem.create({
        userId: testUser,
        title: "Bad URL",
        originalUrl: "not-a-url",
        platform: "web",
        contentType: "article",
        actionType: "save",
      } as any)
    ).rejects.toThrow();
  });

  it("should validate enum values", async () => {
    await expect(
      SavedItem.create({
        userId: testUser,
        title: "Bad Platform",
        originalUrl: "https://example.com",
        platform: "invalid_platform",
        contentType: "article",
        actionType: "save",
      } as any)
    ).rejects.toThrow();
  });

  it("should support all content types", async () => {
    const contentTypes: string[] = [
      "video", "image", "article", "shopping", "music", "learning", "bookmark",
    ];

    for (const ct of contentTypes) {
      const item = (await SavedItem.create({
        userId: testUser,
        title: `Item ${ct}`,
        originalUrl: `https://example.com/${ct}`,
        platform: "web",
        contentType: ct as any,
        actionType: "save",
      })) as unknown as SavedItemDocument;
      expect(item.contentType).toBe(ct);
    }
  });

  it("should support all platforms", async () => {
    const platforms: string[] = [
      "youtube", "instagram", "tiktok", "twitter", "pinterest",
      "amazon", "shopify", "ebay", "udemy", "coursera",
      "spotify", "apple_music", "web", "other",
    ];

    for (const p of platforms) {
      const item = (await SavedItem.create({
        userId: testUser,
        title: `Item ${p}`,
        originalUrl: `https://example.com/${p}`,
        platform: p as any,
        contentType: "bookmark",
        actionType: "save",
      })) as unknown as SavedItemDocument;
      expect(item.platform).toBe(p);
    }
  });

  it("should store optional metadata", async () => {
    const item = (await SavedItem.create({
      userId: testUser,
      title: "With Metadata",
      originalUrl: "https://example.com",
      platform: "web",
      contentType: "article",
      actionType: "save",
      metadata: { author: "John", wordCount: 500 },
    })) as unknown as SavedItemDocument;

    expect(item.metadata).toEqual({ author: "John", wordCount: 500 });
  });

  it("should store collectionIds and tags", async () => {
    const item = (await SavedItem.create({
      userId: testUser,
      title: "With Collections and Tags",
      originalUrl: "https://example.com",
      platform: "web",
      contentType: "article",
      actionType: "save",
      collectionIds: [new mongoose.Types.ObjectId()],
      tags: ["saved", "important"],
      captureMethod: "automatic",
    })) as unknown as SavedItemDocument;

    expect(item.collectionIds.length).toBe(1);
    expect(item.tags).toEqual(["saved", "important"]);
    expect(item.captureMethod).toBe("automatic");
  });

  it("should enforce user ownership", async () => {
    const item = await SavedItem.create({
      userId: testUser,
      title: "Owned Item",
      originalUrl: "https://example.com",
      platform: "web",
      contentType: "article",
      actionType: "save",
    });

    const found = await SavedItem.findById(item._id);
    expect(found?.userId.toString()).toBe(testUser.toString());
  });
});