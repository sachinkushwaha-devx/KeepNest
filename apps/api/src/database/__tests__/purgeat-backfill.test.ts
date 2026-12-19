/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import mongoose from "mongoose";
import { Session } from "../models/Session";
import { User } from "../models/User";
import {
  setupDatabase,
  teardownDatabase,
  clearDatabase,
} from "./setup";
import {
  backfillPurgeAt,
  BackfillResult,
} from "../migrations/backfill-purgeat";
import {
  verifyPurgeAt,
  VerificationResult,
} from "../migrations/verify-purgeat";
import {
  provisionSessionTtl,
  TtlProvisionResult,
} from "../migrations/provision-session-ttl";

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function makeExpiresAt(daysFromNow: number): Date {
  return new Date(Date.now() + daysFromNow * 86400000);
}

function makePurgeAt(expiresAt: Date): Date {
  return new Date(expiresAt.getTime() + THIRTY_DAYS_MS);
}

describe("Session purgeAt lifecycle — Stage 2", () => {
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

  describe("1. New Session creation — purgeAt = expiresAt + 30 days", () => {
    it("should set purgeAt to expiresAt + 30 days on creation", async () => {
      const expiresAt = makeExpiresAt(30);
      const session = await Session.create({
        userId: testUser,
        familyId: "fam_001",
        refreshTokenHash: "hash_abc123",
        expiresAt,
        purgeAt: makePurgeAt(expiresAt),
        revoked: false,
      });

      expect(session.purgeAt).toBeInstanceOf(Date);
      expect(session.purgeAt!.getTime()).toBe(
        expiresAt.getTime() + THIRTY_DAYS_MS
      );
    });

    it("should reject session without purgeAt", async () => {
      await expect(
        Session.create({
          userId: testUser,
          familyId: "fam_002",
          refreshTokenHash: "hash_no_purge",
          expiresAt: makeExpiresAt(30),
          revoked: false,
        } as any)
      ).rejects.toThrow();
    });
  });

  describe("2. Historical backfill — repair missing purgeAt", () => {
    it("should repair missing purgeAt when expiresAt is valid", async () => {
      const expiresAt = makeExpiresAt(10);
      // Insert without purgeAt via raw collection to simulate missing purgeAt
      await Session.collection.insertOne({
        userId: testUser,
        familyId: "fam_missing_purge",
        refreshTokenHash: "hash_missing_purge",
        expiresAt,
        revoked: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result: BackfillResult = await backfillPurgeAt();

      expect(result.processed).toBe(1);
      expect(result.repaired).toBe(1);
      expect(result.skipped).toBe(0);
      expect(result.operatorReview).toBe(0);

      const session = await Session.findOne({ familyId: "fam_missing_purge" });
      expect(session?.purgeAt).toBeInstanceOf(Date);
      expect(session?.purgeAt!.getTime()).toBe(
        expiresAt.getTime() + THIRTY_DAYS_MS
      );
    });

    it("should repair invalid purgeAt when expiresAt is valid", async () => {
      const expiresAt = makeExpiresAt(10);
      // Insert with invalid purgeAt via raw collection (bypasses Mongoose validation)
      await Session.collection.insertOne({
        userId: testUser,
        familyId: "fam_invalid_purge",
        refreshTokenHash: "hash_invalid_purge",
        expiresAt,
        purgeAt: "not-a-date" as any,
        revoked: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result: BackfillResult = await backfillPurgeAt();

      expect(result.repaired).toBe(1);

      const session = await Session.findOne({ familyId: "fam_invalid_purge" });
      expect(session?.purgeAt).toBeInstanceOf(Date);
      expect(session?.purgeAt!.getTime()).toBe(
        expiresAt.getTime() + THIRTY_DAYS_MS
      );
    });

    it("should repair too-early purgeAt when expiresAt is valid", async () => {
      const expiresAt = makeExpiresAt(10);
      const tooEarlyPurgeAt = new Date(expiresAt.getTime() + 5 * 86400000);
      await Session.create({
        userId: testUser,
        familyId: "fam_early_purge",
        refreshTokenHash: "hash_early_purge",
        expiresAt,
        purgeAt: tooEarlyPurgeAt,
        revoked: false,
      });

      const result: BackfillResult = await backfillPurgeAt();

      expect(result.repaired).toBe(1);

      const session = await Session.findOne({ familyId: "fam_early_purge" });
      expect(session?.purgeAt!.getTime()).toBe(
        expiresAt.getTime() + THIRTY_DAYS_MS
      );
    });

    it("should skip records with already-valid purgeAt", async () => {
      const expiresAt = makeExpiresAt(10);
      const validPurgeAt = makePurgeAt(expiresAt);
      await Session.create({
        userId: testUser,
        familyId: "fam_valid_purge",
        refreshTokenHash: "hash_valid_purge",
        expiresAt,
        purgeAt: validPurgeAt,
        revoked: false,
      });

      const result: BackfillResult = await backfillPurgeAt();

      expect(result.skipped).toBe(1);
      expect(result.repaired).toBe(0);
    });
  });

  describe("3. Historical backfill — operator review", () => {
    it("should flag records with missing expiresAt for operator review", async () => {
      // Insert without expiresAt via raw collection (bypasses Mongoose validation)
      await Session.collection.insertOne({
        userId: testUser,
        familyId: "fam_no_expires",
        refreshTokenHash: "hash_no_expires",
        purgeAt: makePurgeAt(new Date()),
        revoked: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result: BackfillResult = await backfillPurgeAt();

      expect(result.operatorReview).toBe(1);
      expect(result.operatorReviewRecords).toHaveLength(1);
      expect(result.operatorReviewRecords[0].reason).toBe("missing_expiresAt");

      const session = await Session.findOne({ familyId: "fam_no_expires" });
      expect(session?.purgeAt).toBeUndefined();
    });

    it("should flag records with invalid expiresAt for operator review", async () => {
      // Insert with invalid expiresAt via raw collection (bypasses Mongoose validation)
      await Session.collection.insertOne({
        userId: testUser,
        familyId: "fam_invalid_expires",
        refreshTokenHash: "hash_invalid_expires",
        expiresAt: "not-a-date" as any,
        purgeAt: makePurgeAt(new Date()),
        revoked: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result: BackfillResult = await backfillPurgeAt();

      expect(result.operatorReview).toBe(1);
      expect(result.operatorReviewRecords[0].reason).toBe("invalid_expiresAt");

      const session = await Session.findOne({ familyId: "fam_invalid_expires" });
      expect(session?.purgeAt).toBeUndefined();
    });

    it("should never delete records during backfill", async () => {
      const expiresAt = makeExpiresAt(10);
      // Insert without purgeAt via raw collection
      await Session.collection.insertOne({
        userId: testUser,
        familyId: "fam_no_delete",
        refreshTokenHash: "hash_no_delete",
        expiresAt,
        revoked: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      await backfillPurgeAt();

      const count = await Session.countDocuments({});
      expect(count).toBe(1);
    });

    it("should be idempotent — rerunning produces same result", async () => {
      const expiresAt = makeExpiresAt(10);
      // Insert without purgeAt via raw collection
      await Session.collection.insertOne({
        userId: testUser,
        familyId: "fam_idempotent",
        refreshTokenHash: "hash_idempotent",
        expiresAt,
        revoked: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result1: BackfillResult = await backfillPurgeAt();
      const result2: BackfillResult = await backfillPurgeAt();

      expect(result1.repaired).toBe(1);
      expect(result2.repaired).toBe(0);
      expect(result2.skipped).toBe(1);
    });
  });

  describe("4. Verification conditions", () => {
    it("should pass when all records have valid purgeAt", async () => {
      const expiresAt = makeExpiresAt(10);
      await Session.create({
        userId: testUser,
        familyId: "fam_pass",
        refreshTokenHash: "hash_pass",
        expiresAt,
        purgeAt: makePurgeAt(expiresAt),
        revoked: false,
      });

      const result: VerificationResult = await verifyPurgeAt();

      expect(result.passed).toBe(true);
      expect(result.condition1).toBe(true);
      expect(result.condition2).toBe(true);
      expect(result.condition3).toBe(true);
      expect(result.totalRecords).toBe(1);
    });

    it("should fail condition 1 when purgeAt is missing with valid expiresAt", async () => {
      const expiresAt = makeExpiresAt(10);
      // Insert without purgeAt via raw collection
      await Session.collection.insertOne({
        userId: testUser,
        familyId: "fam_fail_c1",
        refreshTokenHash: "hash_fail_c1",
        expiresAt,
        revoked: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result: VerificationResult = await verifyPurgeAt();

      expect(result.passed).toBe(false);
      expect(result.condition1).toBe(false);
      expect(result.condition1Failures).toBe(1);
    });

    it("should fail condition 1 when purgeAt is too early", async () => {
      const expiresAt = makeExpiresAt(10);
      const tooEarly = new Date(expiresAt.getTime() + 10 * 86400000);
      await Session.create({
        userId: testUser,
        familyId: "fam_fail_c1b",
        refreshTokenHash: "hash_fail_c1b",
        expiresAt,
        purgeAt: tooEarly,
        revoked: false,
      });

      const result: VerificationResult = await verifyPurgeAt();

      expect(result.passed).toBe(false);
      expect(result.condition1).toBe(false);
      expect(result.condition3).toBe(false);
    });

    it("should fail condition 2 when operator-review record has purgeAt set", async () => {
      // Insert with missing expiresAt but has purgeAt via raw collection
      await Session.collection.insertOne({
        userId: testUser,
        familyId: "fam_fail_c2",
        refreshTokenHash: "hash_fail_c2",
        purgeAt: makePurgeAt(new Date()),
        revoked: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result: VerificationResult = await verifyPurgeAt();

      expect(result.passed).toBe(false);
      expect(result.condition2).toBe(false);
      expect(result.condition2Failures).toBe(1);
    });

    it("should fail condition 3 when purgeAt < expiresAt + 30 days", async () => {
      const expiresAt = makeExpiresAt(10);
      const tooEarly = new Date(expiresAt.getTime() + 15 * 86400000);
      await Session.create({
        userId: testUser,
        familyId: "fam_fail_c3",
        refreshTokenHash: "hash_fail_c3",
        expiresAt,
        purgeAt: tooEarly,
        revoked: false,
      });

      const result: VerificationResult = await verifyPurgeAt();

      expect(result.passed).toBe(false);
      expect(result.condition3).toBe(false);
      expect(result.condition3Failures).toBe(1);
    });

    it("should allow legitimately expired records (purgeAt in the past)", async () => {
      const pastDate = new Date(Date.now() - 100000);
      const expiresAt = new Date(pastDate.getTime() - THIRTY_DAYS_MS);
      await Session.create({
        userId: testUser,
        familyId: "fam_expired",
        refreshTokenHash: "hash_expired",
        expiresAt,
        purgeAt: pastDate,
        revoked: false,
      });

      const result: VerificationResult = await verifyPurgeAt();

      expect(result.passed).toBe(true);
      expect(result.condition1).toBe(true);
      expect(result.condition3).toBe(true);
    });
  });

  describe("5. TTL creation gate", () => {
    it("should block TTL index creation when verification fails", async () => {
      const expiresAt = makeExpiresAt(10);
      // Insert without purgeAt via raw collection (bypasses Mongoose validation)
      await Session.collection.insertOne({
        userId: testUser,
        familyId: "fam_block_ttl",
        refreshTokenHash: "hash_block_ttl",
        expiresAt,
        revoked: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const verification = await verifyPurgeAt();
      expect(verification.passed).toBe(false);

      const result: TtlProvisionResult = await provisionSessionTtl(
        verification.passed
      );

      expect(result.created).toBe(false);
      expect(result.skipped).toBe(true);
      expect(result.reason).toContain("Verification conditions not met");
    });

    it("should allow TTL index creation when verification passes", async () => {
      // Drop all secondary indexes so TTL index definitely doesn't exist
      await Session.collection.dropIndexes().catch(() => {});

      const expiresAt = makeExpiresAt(10);
      await Session.create({
        userId: testUser,
        familyId: "fam_allow_ttl",
        refreshTokenHash: "hash_allow_ttl",
        expiresAt,
        purgeAt: makePurgeAt(expiresAt),
        revoked: false,
      });

      const verification = await verifyPurgeAt();
      expect(verification.passed).toBe(true);

      const result: TtlProvisionResult = await provisionSessionTtl(
        verification.passed
      );

      expect(result.created).toBe(true);
      expect(result.reason).toContain("created successfully");

      const indexes = await Session.collection.indexes();
      const ttlIndex = indexes.find(
        (idx) => idx.name === "idx_sessions_purgeAt_ttl_0"
      );
      expect(ttlIndex).toBeDefined();
      expect(ttlIndex?.expireAfterSeconds).toBe(0);
    });

    it("should be idempotent — rerunning TTL provisioning when index exists", async () => {
      // Drop all secondary indexes
      await Session.collection.dropIndexes().catch(() => {});

      const expiresAt = makeExpiresAt(10);
      await Session.create({
        userId: testUser,
        familyId: "fam_idem_ttl",
        refreshTokenHash: "hash_idem_ttl",
        expiresAt,
        purgeAt: makePurgeAt(expiresAt),
        revoked: false,
      });

      const verification = await verifyPurgeAt();
      expect(verification.passed).toBe(true);

      const result1: TtlProvisionResult = await provisionSessionTtl(true);
      const result2: TtlProvisionResult = await provisionSessionTtl(true);

      expect(result1.created).toBe(true);
      expect(result2.created).toBe(false);
      expect(result2.skipped).toBe(true);
      expect(result2.reason).toContain("already exists");
    });

    it("should not create TTL index when explicitly passed false", async () => {
      const result: TtlProvisionResult = await provisionSessionTtl(false);
      expect(result.created).toBe(false);
      expect(result.reason).toContain("Verification conditions not met");
    });
  });

  describe("6. End-to-end migration pipeline", () => {
    it("should complete full pipeline: backfill -> verify -> TTL", async () => {
      const validExpiresAt = makeExpiresAt(10);
      // Insert valid record without purgeAt via raw collection
      await Session.collection.insertOne({
        userId: testUser,
        familyId: "fam_pipeline_valid",
        refreshTokenHash: "hash_pipeline_valid",
        expiresAt: validExpiresAt,
        revoked: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      // Insert invalid record (missing expiresAt) with purgeAt via raw collection
      await Session.collection.insertOne({
        userId: testUser,
        familyId: "fam_pipeline_invalid",
        refreshTokenHash: "hash_pipeline_invalid",
        purgeAt: makePurgeAt(new Date()),
        revoked: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      // Step 1: Backfill
      const backfill = await backfillPurgeAt();
      expect(backfill.repaired).toBe(1);
      expect(backfill.operatorReview).toBe(1);

      // Step 2: Verify — operator-review record purgeAt was unset by backfill
      const verification = await verifyPurgeAt();
      expect(verification.condition2).toBe(true);
      expect(verification.condition1).toBe(true);
      expect(verification.passed).toBe(true);

      // Step 3: TTL provisioning — drop all indexes first so TTL can be created
      await Session.collection.dropIndexes().catch(() => {});
      const ttl = await provisionSessionTtl(verification.passed);
      expect(ttl.created).toBe(true);
    });
  });
});