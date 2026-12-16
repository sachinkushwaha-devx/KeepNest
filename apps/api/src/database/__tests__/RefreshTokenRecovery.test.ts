/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { RefreshTokenRecovery } from "../models/RefreshTokenRecovery";
import { setupDatabase, teardownDatabase, clearDatabase } from "./setup";

describe("RefreshTokenRecovery Model", () => {
  beforeAll(async () => {
    await setupDatabase();
  });

  afterAll(async () => {
    await teardownDatabase();
  });

  beforeEach(async () => {
    await clearDatabase();
  });

  it("should create a recovery record with required fields", async () => {
    const record = await RefreshTokenRecovery.create({
      sourceTokenHash: "hash_source",
      successorTokenEncrypted: "encrypted_ciphertext",
      iv: "base64_iv",
      authTag: "base64_tag",
      expiresAt: new Date(Date.now() + 30000),
      used: false,
    });

    expect(record.id).toBeDefined();
    expect(record.sourceTokenHash).toBe("hash_source");
    expect(record.successorTokenEncrypted).toBe("encrypted_ciphertext");
    expect(record.iv).toBe("base64_iv");
    expect(record.authTag).toBe("base64_tag");
    expect(record.used).toBe(false);
    expect(record.createdAt).toBeInstanceOf(Date);
  });

  it("should require sourceTokenHash", async () => {
    await expect(
      RefreshTokenRecovery.create({
        successorTokenEncrypted: "ct",
        iv: "iv",
        authTag: "tag",
        expiresAt: new Date(),
        used: false,
      } as any)
    ).rejects.toThrow();
  });

  it("should enforce unique sourceTokenHash", async () => {
    await RefreshTokenRecovery.create({
      sourceTokenHash: "unique_source",
      successorTokenEncrypted: "ct1",
      iv: "iv1",
      authTag: "tag1",
      expiresAt: new Date(Date.now() + 30000),
      used: false,
    });

    await expect(
      RefreshTokenRecovery.create({
        sourceTokenHash: "unique_source",
        successorTokenEncrypted: "ct2",
        iv: "iv2",
        authTag: "tag2",
        expiresAt: new Date(Date.now() + 30000),
        used: false,
      })
    ).rejects.toThrow();
  });

  it("should support marking as used", async () => {
    const record = await RefreshTokenRecovery.create({
      sourceTokenHash: "hash_to_use",
      successorTokenEncrypted: "ct",
      iv: "iv",
      authTag: "tag",
      expiresAt: new Date(Date.now() + 30000),
      used: false,
    });

    expect(record.used).toBe(false);

    record.used = true;
    await record.save();

    const updated = await RefreshTokenRecovery.findById(record._id);
    expect(updated?.used).toBe(true);
  });
});