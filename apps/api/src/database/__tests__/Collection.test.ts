/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import mongoose from "mongoose";
import { User } from "../models/User";
import { Collection } from "../models/Collection";
import type { CollectionDocument } from "../models/Collection";
import { setupDatabase, teardownDatabase, clearDatabase } from "./setup";

describe("Collection Model", () => {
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

  it("should create a collection with required fields", async () => {
    const collection = (await Collection.create({
      userId: testUser,
      name: "My Collection",
    })) as unknown as CollectionDocument;

    expect(collection.id).toBeDefined();
    expect(collection.userId.toString()).toBe(testUser.toString());
    expect(collection.name).toBe("My Collection");
    expect(collection.isDefault).toBe(false);
    expect(collection.createdAt).toBeInstanceOf(Date);
    expect(collection.updatedAt).toBeInstanceOf(Date);
  });

  it("should require userId", async () => {
    await expect(
      Collection.create({
        name: "No User",
      } as any)
    ).rejects.toThrow();
  });

  it("should require name", async () => {
    await expect(
      Collection.create({
        userId: testUser,
        name: "",
      } as any)
    ).rejects.toThrow();
  });

  it("should support optional fields", async () => {
    const collection = (await Collection.create({
      userId: testUser,
      name: "Full Collection",
      description: "A test collection",
      icon: "https://example.com/icon.png",
      color: "#FF5733",
      isDefault: true,
    })) as unknown as CollectionDocument;

    expect(collection.description).toBe("A test collection");
    expect(collection.icon).toBe("https://example.com/icon.png");
    expect(collection.color).toBe("#FF5733");
    expect(collection.isDefault).toBe(true);
  });

  it("should support optional parentId for nested collections", async () => {
    const parent = await Collection.create({
      userId: testUser,
      name: "Parent Collection",
    });

    const child = (await Collection.create({
      userId: testUser,
      name: "Child Collection",
      parentId: parent._id,
    })) as unknown as CollectionDocument;

    expect(child.parentId?.toString()).toBe(parent._id.toString());
  });

  it("should enforce user ownership via userId reference", async () => {
    const collection = await Collection.create({
      userId: testUser,
      name: "Owned Collection",
    });

    const found = await Collection.findById(collection._id);
    expect(found?.userId.toString()).toBe(testUser.toString());
  });
});