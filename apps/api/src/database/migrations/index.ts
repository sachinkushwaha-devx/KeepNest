/**
 * Migration runner entry point for purgeAt lifecycle (Stage 2).
 *
 * Orchestrates: backfill -> verify -> TTL provisioning.
 * Records durable state in MigrationState for crash recovery.
 *
 * Safety boundaries:
 * - Does NOT run backfill against production (caller decides when to invoke).
 * - Does NOT create, drop, or modify production indexes (only defines the gate).
 * - Does NOT execute production migrations (caller decides when to run).
 * - Does NOT implement the distributed migration lock (Issue 1 - unresolved).
 * - Does NOT implement refresh-token recovery or authentication endpoints.
 * - Does NOT modify Phase 1 or Phase 2 behavior.
 * - Keeps autoIndex disabled.
 * - Does NOT reintroduce schema-level automatic TTL creation.
 */

import { connectDatabase, disconnectDatabase } from "../connection";
import { MigrationState } from "./state";
import { backfillPurgeAt, BackfillResult } from "./backfill-purgeat";
import { verifyPurgeAt, VerificationResult } from "./verify-purgeat";
import { provisionSessionTtl, TtlProvisionResult } from "./provision-session-ttl";

const MIGRATION_ID = "session-purgeat-backfill-v1";
const COLLECTION_NAME = "sessions";

export interface MigrationRunResult {
  backfill: BackfillResult;
  verification: VerificationResult;
  ttlProvision: TtlProvisionResult;
  overallPassed: boolean;
}

/**
 * Runs the full purgeAt migration pipeline.
 *
 * Steps:
 *   1. Record started state in MigrationState.
 *   2. Run backfillPurgeAt().
 *   3. Update MigrationState with backfill results.
 *   4. Run verifyPurgeAt().
 *   5. Update MigrationState with verification results.
 *   6. If verification passes, provision Session TTL index.
 *   7. Record final state in MigrationState.
 *
 * @returns MigrationRunResult with all step results.
 */
export async function runPurgeAtMigration(): Promise<MigrationRunResult> {
  await connectDatabase();

  try {
    // Step 1: Record started state
    await MigrationState.findOneAndUpdate(
      { migrationId: MIGRATION_ID, collectionName: COLLECTION_NAME },
      {
        $set: {
          state: "started",
          fencingToken: 0,
          checkpoint: {
            startedAt: new Date(),
            recordCount: 0,
            backfilledCount: 0,
            operatorReviewCount: 0,
            allConditionsPassed: false,
          },
          verificationConditions: {
            condition1: false,
            condition2: false,
            condition3: false,
          },
        },
        $setOnInsert: { createdAt: new Date() },
      },
      { upsert: true, new: true }
    );

    // Step 2: Run backfill
    const backfill = await backfillPurgeAt();

    // Update state with backfill results
    await MigrationState.findOneAndUpdate(
      { migrationId: MIGRATION_ID, collectionName: COLLECTION_NAME },
      {
        $set: {
          state: "in_progress",
          checkpoint: {
            startedAt: new Date(),
            recordCount: backfill.processed,
            backfilledCount: backfill.repaired,
            operatorReviewCount: backfill.operatorReview,
            allConditionsPassed: false,
          },
        },
      }
    );

    // Step 3: Run verification
    const verification = await verifyPurgeAt();

    // Update state with verification results
    await MigrationState.findOneAndUpdate(
      { migrationId: MIGRATION_ID, collectionName: COLLECTION_NAME },
      {
        $set: {
          verificationConditions: {
            condition1: verification.condition1,
            condition2: verification.condition2,
            condition3: verification.condition3,
            notes: verification.failureDetails.join("; "),
          },
        },
      }
    );

    // Step 4: Provision TTL index only if verification passes
    const ttlProvision = await provisionSessionTtl(verification.passed);

    // Step 5: Record final state
    const finalState = verification.passed && ttlProvision.created
      ? "completed"
      : verification.passed && !ttlProvision.created
        ? "completed" // TTL already existed or was skipped for non-error reason
        : "failed";

    await MigrationState.findOneAndUpdate(
      { migrationId: MIGRATION_ID, collectionName: COLLECTION_NAME },
      {
        $set: {
          state: finalState,
          checkpoint: {
            startedAt: new Date(),
            completedAt: new Date(),
            recordCount: backfill.processed,
            backfilledCount: backfill.repaired,
            operatorReviewCount: backfill.operatorReview,
            allConditionsPassed: verification.passed,
          },
        },
      }
    );

    return {
      backfill,
      verification,
      ttlProvision,
      overallPassed: verification.passed && (ttlProvision.created || ttlProvision.skipped),
    };
  } finally {
    await disconnectDatabase();
  }
}

export default runPurgeAtMigration;