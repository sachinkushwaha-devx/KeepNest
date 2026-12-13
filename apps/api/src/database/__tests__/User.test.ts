/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { User } from "../models/User";
import type { UserDocument } from "../models/User";
import { setupDatabase, teardownDatabase, clearDatabase } from "./setup";

describe("User Model", () => {
  beforeAll(async () => {
    await setupDatabase();
  });

  afterAll(async () => {
    await teardownDatabase();
  });

  beforeEach(async () => {
    await clearDatabase();
  });

  it("should create a user with required fields", async () => {
    const user = (await User.create({
      name: "John Doe",
      email: "John.Doe@Example.com",
      passwordHash: "hashed_password_123",
    })) as unknown as UserDocument;

    expect(user.id).toBeDefined();
    expect(user.name).toBe("John Doe");
    expect(user.email).toBe("john.doe@example.com");
    expect(user.passwordHash).toBe("hashed_password_123");
    expect(user.createdAt).toBeInstanceOf(Date);
    expect(user.updatedAt).toBeInstanceOf(Date);
  });

  it("should normalize email to lowercase", async () => {
    const user = (await User.create({
      name: "Test User",
      email: "USER@DOMAIN.COM",
      passwordHash: "hash",
    })) as unknown as UserDocument;

    expect(user.email).toBe("user@domain.com");
  });

  it("should trim whitespace from email", async () => {
    const user = (await User.create({
      name: "Test User",
      email: "  user@domain.com  ",
      passwordHash: "hash",
    })) as unknown as UserDocument;

    expect(user.email).toBe("user@domain.com");
  });

  it("should enforce unique email", async () => {
    await User.create({
      name: "User One",
      email: "unique@test.com",
      passwordHash: "hash1",
    });

    await expect(
      User.create({
        name: "User Two",
        email: "UNIQUE@TEST.COM",
        passwordHash: "hash2",
      })
    ).rejects.toThrow();
  });

  it("should require name field", async () => {
    await expect(
      User.create({
        name: "",
        email: "test@test.com",
        passwordHash: "hash",
      } as any)
    ).rejects.toThrow();
  });

  it("should require email field", async () => {
    await expect(
      User.create({
        name: "Test",
        email: "",
        passwordHash: "hash",
      } as any)
    ).rejects.toThrow();
  });

  it("should require passwordHash field", async () => {
    await expect(
      User.create({
        name: "Test",
        email: "test@test.com",
        passwordHash: "",
      } as any)
    ).rejects.toThrow();
  });

  it("should store optional avatar URL", async () => {
    const user = (await User.create({
      name: "Test User",
      email: "avatar@test.com",
      passwordHash: "hash",
      avatar: "https://example.com/avatar.jpg",
    })) as unknown as UserDocument;

    expect(user.avatar).toBe("https://example.com/avatar.jpg");
  });

  it("should not expose passwordHash in JSON", async () => {
    const user = await User.create({
      name: "Test User",
      email: "nopassword@test.com",
      passwordHash: "secret_hash",
    });

    const json = user.toJSON();
    expect(json.passwordHash).toBeUndefined();
  });

  it("should find user by email case-insensitively", async () => {
    await User.create({
      name: "Test User",
      email: "FindMe@Test.com",
      passwordHash: "hash",
    });

    const found = await User.findByEmail("findme@test.com");
    expect(found).not.toBeNull();
    expect(found?.name).toBe("Test User");

    const foundUpper = await User.findByEmail("FINDME@TEST.COM");
    expect(foundUpper).not.toBeNull();
    expect(foundUpper?.name).toBe("Test User");
  });
});