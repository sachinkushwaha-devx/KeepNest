import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import mongoose from "mongoose";
import { User, Session, RefreshTokenRecovery } from "../../../database";
import {
  generateRefreshToken,
  hashRefreshToken,
  rotateRefreshToken,
  recoverRefreshToken,
} from "../refresh-token.service";
import { setupDatabase, teardownDatabase, clearDatabase } from "../../../database/__tests__/setup";

describe("Refresh Token Service", () => {
  let testUser: mongoose.Types.ObjectId;
  let familyId: string;

  beforeAll(async () => {
    await setupDatabase();
    const user = await User.create({
      name: "Owner",
      email: "owner@test.com",
      passwordHash: "hash",
    });
    testUser = user._id;
    familyId = "fam_test_001";
  });

  afterAll(async () => {
    await teardownDatabase();
  });

  beforeEach(async () => {
    await clearDatabase();
  });

  it("should rotate refresh token A -> B", async () => {
    const opaqueA = generateRefreshToken();
    const hashA = await hashRefreshToken(opaqueA);

    await Session.create({
      userId: testUser,
      familyId,
      refreshTokenHash: hashA,
      expiresAt: new Date(Date.now() + 86400000),
      purgeAt: new Date(Date.now() + 172800000),
      revoked: false,
    });

    const result = await rotateRefreshToken(hashA, testUser.toString(), familyId);

    expect(result.newTokenHash).toBeDefined();
    expect(result.opaqueToken).toBeDefined();
    expect(result.sessionId).toBeDefined();
    expect(result.newTokenHash).not.toBe(hashA);

    const pred = await Session.findOne({ refreshTokenHash: hashA });
    expect(pred?.revoked).toBe(true);
    expect(pred?.revokedReason).toBe("rotation");

    const succ = await Session.findOne({ refreshTokenHash: result.newTokenHash });
    expect(succ).not.toBeNull();
    expect(succ?.revoked).toBe(false);
    expect(succ?.rotatedFrom).toBe(hashA);
    expect(succ?.familyId).toBe(familyId);

    const recovery = await RefreshTokenRecovery.findOne({ sourceTokenHash: hashA });
    expect(recovery).not.toBeNull();
    if (recovery) {
      expect(recovery.used).toBe(false);
    }
  });

  it("should handle concurrent refresh requests with idempotent recovery", async () => {
    const opaqueA = generateRefreshToken();
    const hashA = await hashRefreshToken(opaqueA);

    await Session.create({
      userId: testUser,
      familyId,
      refreshTokenHash: hashA,
      expiresAt: new Date(Date.now() + 86400000),
      purgeAt: new Date(Date.now() + 172800000),
      revoked: false,
    });

    const result1 = await rotateRefreshToken(hashA, testUser.toString(), familyId);
    await rotateRefreshToken(hashA, testUser.toString(), familyId);

    expect(result1.newTokenHash).toBeDefined();
    expect(result1.opaqueToken).toBeDefined();

    const recovered = await recoverRefreshToken(hashA);
    expect(recovered).not.toBeNull();
    if (recovered) {
      expect(recovered.opaqueToken).toBe(result1.opaqueToken);
      expect(recovered.sessionId).toBe(result1.sessionId);
    }

    const rec = await RefreshTokenRecovery.findOne({ sourceTokenHash: hashA });
    expect(rec?.used).toBe(true);
  });

  it("should recover lost response: retry with old token within grace window", async () => {
    const opaqueA = generateRefreshToken();
    const hashA = await hashRefreshToken(opaqueA);

    await Session.create({
      userId: testUser,
      familyId,
      refreshTokenHash: hashA,
      expiresAt: new Date(Date.now() + 86400000),
      purgeAt: new Date(Date.now() + 172800000),
      revoked: false,
    });

    const result = await rotateRefreshToken(hashA, testUser.toString(), familyId);

    const recovered = await recoverRefreshToken(hashA);
    expect(recovered).not.toBeNull();
    if (recovered) {
      expect(recovered.opaqueToken).toBe(result.opaqueToken);
      expect(recovered.sessionId).toBe(result.sessionId);
    }
  });

  it("should not recover after grace window expires", async () => {
    const opaqueA = generateRefreshToken();
    const hashA = await hashRefreshToken(opaqueA);

    await Session.create({
      userId: testUser,
      familyId,
      refreshTokenHash: hashA,
      expiresAt: new Date(Date.now() + 86400000),
      purgeAt: new Date(Date.now() + 172800000),
      revoked: false,
    });

    await rotateRefreshToken(hashA, testUser.toString(), familyId);

    await RefreshTokenRecovery.updateOne(
      { sourceTokenHash: hashA },
      { $set: { expiresAt: new Date(Date.now() - 1000) } }
    );

    const recovered = await recoverRefreshToken(hashA);
    expect(recovered).toBeNull();
  });

  it("should not revoke family for expired rotated token", async () => {
    const opaqueA = generateRefreshToken();
    const hashA = await hashRefreshToken(opaqueA);

    await Session.create({
      userId: testUser,
      familyId,
      refreshTokenHash: hashA,
      expiresAt: new Date(Date.now() - 1000),
      purgeAt: new Date(Date.now() + 172800000),
      revoked: false,
    });

    await expect(
      rotateRefreshToken(hashA, testUser.toString(), familyId)
    ).rejects.toThrow();

    const sessions = await Session.find({ familyId });
    expect(sessions.length).toBe(1);
    expect(sessions[0]?.revoked).toBe(false);
  });

  it("should handle chain walking: A -> B -> C, retry with A", async () => {
    const opaqueA = generateRefreshToken();
    const hashA = await hashRefreshToken(opaqueA);

    await Session.create({
      userId: testUser,
      familyId,
      refreshTokenHash: hashA,
      expiresAt: new Date(Date.now() + 86400000),
      purgeAt: new Date(Date.now() + 172800000),
      revoked: false,
    });

    const resultB = await rotateRefreshToken(hashA, testUser.toString(), familyId);
    const resultC = await rotateRefreshToken(
      resultB.newTokenHash,
      testUser.toString(),
      familyId
    );

    const recovered = await recoverRefreshToken(hashA);
    expect(recovered).toBeNull();

    const sessions = await Session.find({ familyId });
    const active = sessions.filter((s: { revoked: boolean }) => !s.revoked);
    expect(active.length).toBe(1);
    expect(active[0]?.refreshTokenHash).toBe(resultC.newTokenHash);
  });

  it("should not create duplicate successor for same predecessor", async () => {
    const opaqueA = generateRefreshToken();
    const hashA = await hashRefreshToken(opaqueA);

    await Session.create({
      userId: testUser,
      familyId,
      refreshTokenHash: hashA,
      expiresAt: new Date(Date.now() + 86400000),
      purgeAt: new Date(Date.now() + 172800000),
      revoked: false,
    });

    const result1 = await rotateRefreshToken(hashA, testUser.toString(), familyId);

    // Second call is idempotent: returns existing successor instead of creating a duplicate
    const result2 = await rotateRefreshToken(hashA, testUser.toString(), familyId);
    expect(result2.sessionId).toBe(result1.sessionId);
    expect(result2.opaqueToken).toBe(result1.opaqueToken);

    const successors = await Session.find({
      familyId,
      rotatedFrom: hashA,
    });
    expect(successors.length).toBe(1);
  });
});