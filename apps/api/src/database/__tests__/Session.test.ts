/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import mongoose from "mongoose";
import { User } from "../models/User";
import { Session } from "../models/Session";
import { setupDatabase, teardownDatabase, clearDatabase } from "./setup";

describe("Session Model", () => {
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

  it("should create a session with required fields", async () => {
    const session = await Session.create({
      userId: testUser,
      familyId: "fam_001",
      refreshTokenHash: "hash_abc123",
      expiresAt: new Date(Date.now() + 86400000),
      purgeAt: new Date(Date.now() + 172800000),
      revoked: false,
    });

    expect(session.id).toBeDefined();
    expect(session.userId.toString()).toBe(testUser.toString());
    expect(session.familyId).toBe("fam_001");
    expect(session.refreshTokenHash).toBe("hash_abc123");
    expect(session.revoked).toBe(false);
    expect(session.createdAt).toBeInstanceOf(Date);
    expect(session.updatedAt).toBeInstanceOf(Date);
  });

  it("should require userId", async () => {
    await expect(
      Session.create({
        familyId: "fam_001",
        refreshTokenHash: "hash_abc123",
        expiresAt: new Date(),
        purgeAt: new Date(),
        revoked: false,
      } as any)
    ).rejects.toThrow();
  });

  it("should require refreshTokenHash", async () => {
    await expect(
      Session.create({
        userId: testUser,
        familyId: "fam_001",
        expiresAt: new Date(),
        purgeAt: new Date(),
        revoked: false,
      } as any)
    ).rejects.toThrow();
  });

  it("should enforce unique refreshTokenHash", async () => {
    await Session.create({
      userId: testUser,
      familyId: "fam_001",
      refreshTokenHash: "unique_hash",
      expiresAt: new Date(Date.now() + 86400000),
      purgeAt: new Date(Date.now() + 172800000),
      revoked: false,
    });

    await expect(
      Session.create({
        userId: testUser,
        familyId: "fam_002",
        refreshTokenHash: "unique_hash",
        expiresAt: new Date(Date.now() + 86400000),
        purgeAt: new Date(Date.now() + 172800000),
        revoked: false,
      })
    ).rejects.toThrow();
  });

  it("should support rotatedFrom chain", async () => {
    const session = await Session.create({
      userId: testUser,
      familyId: "fam_chain",
      refreshTokenHash: "hash_current",
      rotatedFrom: "hash_previous",
      expiresAt: new Date(Date.now() + 86400000),
      purgeAt: new Date(Date.now() + 172800000),
      revoked: false,
    });

    expect(session.rotatedFrom).toBe("hash_previous");
  });

  it("should support revocation with reason and timestamp", async () => {
    const now = new Date();
    const session = await Session.create({
      userId: testUser,
      familyId: "fam_revoke",
      refreshTokenHash: "hash_revoked",
      expiresAt: new Date(Date.now() + 86400000),
      purgeAt: new Date(Date.now() + 172800000),
      revoked: true,
      revokedAt: now,
      revokedReason: "logout",
    });

    expect(session.revoked).toBe(true);
    expect(session.revokedReason).toBe("logout");
    expect(session.revokedAt?.getTime()).toBe(now.getTime());
  });

  it("should enforce user ownership via userId reference", async () => {
    const session = await Session.create({
      userId: testUser,
      familyId: "fam_owned",
      refreshTokenHash: "hash_owned",
      expiresAt: new Date(Date.now() + 86400000),
      purgeAt: new Date(Date.now() + 172800000),
      revoked: false,
    });

    const found = await Session.findById(session._id);
    expect(found?.userId.toString()).toBe(testUser.toString());
  });
});