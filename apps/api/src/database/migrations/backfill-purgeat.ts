/**
 * Historical purgeAt backfill procedure.
 *
 * Scans all Session records and repairs missing, invalid, or too-early purgeAt
 * values using each record's own stored expiresAt. Never derives expiry from
 * current configuration. Never invents expiry dates or deletes records.
 *
 * Records with missing or malformed expiresAt are flagged for operator review
 * and their purgeAt is left unset (unset via raw collection operation to bypass
 * Mongoose schema validation, since purgeAt is required in the schema).
 *
 * Idempotent: safe to rerun; already-correct records are skipped.
 */

import { Session } from "../models/Session";

export interface BackfillOperatorReviewRecord {
  _id: string;
  expiresAt: Date | null;
  reason: "missing_expiresAt" | "invalid_expiresAt";
}

export interface BackfillResult {
  processed: number;
  repaired: number;
  operatorReview: number;
  skipped: number;
  operatorReviewRecords: BackfillOperatorReviewRecord[];
  errors: string[];
}

/**
 * Returns true if the value is a valid Date (not null, not invalid).
 */
function isValidDate(value: unknown): value is Date {
  return value instanceof Date && !isNaN(value.getTime());
}

/**
 * Performs the historical purgeAt backfill.
 *
 * @returns BackfillResult with counts and operator-review records.
 */
export async function backfillPurgeAt(): Promise<BackfillResult> {
  const result: BackfillResult = {
    processed: 0,
    repaired: 0,
    operatorReview: 0,
    skipped: 0,
    operatorReviewRecords: [],
    errors: [],
  };

  const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

  try {
    // Read all sessions via Mongoose (lean for performance)
    const sessions = await Session.find({}).lean().exec();

    for (const doc of sessions) {
      result.processed++;

      const expiresAt = doc.expiresAt as Date | undefined;
      const purgeAt = doc.purgeAt as Date | undefined;
      const _id = doc._id.toString();

      // Case: expiresAt missing or malformed -> operator review, leave purgeAt unset
      if (!isValidDate(expiresAt)) {
        result.operatorReview++;
        result.operatorReviewRecords.push({
          _id,
          expiresAt: expiresAt ?? null,
          reason: expiresAt == null ? "missing_expiresAt" : "invalid_expiresAt",
        });

        // Unset purgeAt via raw collection operation (bypasses schema validation)
        try {
          await Session.collection.updateOne(
            { _id: doc._id },
            { $unset: { purgeAt: "" } }
          );
        } catch (err) {
          result.errors.push(
            `Failed to unset purgeAt for ${_id}: ${err instanceof Error ? err.message : String(err)}`
          );
        }
        continue;
      }

      // Case: expiresAt is valid
      const expectedPurgeAt = new Date(expiresAt.getTime() + THIRTY_DAYS_MS);

      // Check if purgeAt is missing, invalid, or too early
      const purgeAtValid = isValidDate(purgeAt);
      const purgeAtTooEarly =
        purgeAtValid && purgeAt.getTime() < expectedPurgeAt.getTime();

      if (!purgeAtValid || purgeAtTooEarly) {
        // Repair: set purgeAt = expiresAt + 30 days
        try {
          await Session.collection.updateOne(
            { _id: doc._id },
            { $set: { purgeAt: expectedPurgeAt } }
          );
          result.repaired++;
        } catch (err) {
          result.errors.push(
            `Failed to repair purgeAt for ${_id}: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      } else {
        // purgeAt is already valid and not too early
        result.skipped++;
      }
    }
  } catch (err) {
    result.errors.push(
      `Backfill failed: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  return result;
}

export default backfillPurgeAt;