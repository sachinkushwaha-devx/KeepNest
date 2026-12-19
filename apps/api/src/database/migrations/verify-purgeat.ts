/**
 * purgeAt verification conditions.
 *
 * Checks that all Session records satisfy the retention invariants required
 * before the Session TTL index can be safely provisioned.
 *
 * Conditions:
 *   1. Every record with a valid expiresAt must have purgeAt >= expiresAt + 30 days,
 *      OR be flagged for operator review with purgeAt unset.
 *   2. Every operator-review record must have no purgeAt.
 *   3. No record may have purgeAt < expiresAt + 30 days (premature TTL eligibility).
 *
 * Legitimately expired records whose purgeAt is already in the past may remain
 * TTL eligible — they are not required to be changed.
 */

import { Session } from "../models/Session";

export interface VerificationResult {
  passed: boolean;
  condition1: boolean;
  condition2: boolean;
  condition3: boolean;
  totalRecords: number;
  condition1Failures: number;
  condition2Failures: number;
  condition3Failures: number;
  failureDetails: string[];
}

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function isValidDate(value: unknown): value is Date {
  return value instanceof Date && !isNaN(value.getTime());
}

/**
 * Verifies all purgeAt retention conditions.
 *
 * @returns VerificationResult with per-condition pass/fail status and details.
 */
export async function verifyPurgeAt(): Promise<VerificationResult> {
  const result: VerificationResult = {
    passed: false,
    condition1: false,
    condition2: false,
    condition3: false,
    totalRecords: 0,
    condition1Failures: 0,
    condition2Failures: 0,
    condition3Failures: 0,
    failureDetails: [],
  };

  try {
    const sessions = await Session.find({}).lean().exec();
    result.totalRecords = sessions.length;

    for (const doc of sessions) {
      const expiresAt = doc.expiresAt as Date | undefined;
      const purgeAt = doc.purgeAt as Date | undefined;
      const _id = doc._id.toString();

      const expiresAtValid = isValidDate(expiresAt);
      const purgeAtValid = isValidDate(purgeAt);

      // Condition 1: Records with valid expiresAt must have purgeAt >= expiresAt + 30 days
      if (expiresAtValid) {
        const expectedPurgeAt = new Date(expiresAt.getTime() + THIRTY_DAYS_MS);
        if (!purgeAtValid || purgeAt.getTime() < expectedPurgeAt.getTime()) {
          result.condition1Failures++;
          result.failureDetails.push(
            `Condition 1 failed for ${_id}: expiresAt=${expiresAt.toISOString()}, purgeAt=${
              purgeAtValid ? purgeAt.toISOString() : "unset/invalid"
            }, expected>=${expectedPurgeAt.toISOString()}`
          );
        }
      }

      // Condition 2: Operator-review records (no valid expiresAt) must have no purgeAt
      if (!expiresAtValid && purgeAtValid) {
        result.condition2Failures++;
        result.failureDetails.push(
          `Condition 2 failed for ${_id}: expiresAt invalid/missing but purgeAt is set`
        );
      }

      // Condition 3: No record may have purgeAt < expiresAt + 30 days
      if (expiresAtValid && purgeAtValid) {
        const expectedPurgeAt = new Date(expiresAt.getTime() + THIRTY_DAYS_MS);
        if (purgeAt.getTime() < expectedPurgeAt.getTime()) {
          result.condition3Failures++;
          result.failureDetails.push(
            `Condition 3 failed for ${_id}: purgeAt=${purgeAt.toISOString()} is before expiresAt+30d=${expectedPurgeAt.toISOString()}`
          );
        }
      }
    }

    result.condition1 = result.condition1Failures === 0;
    result.condition2 = result.condition2Failures === 0;
    result.condition3 = result.condition3Failures === 0;
    result.passed = result.condition1 && result.condition2 && result.condition3;
  } catch (err) {
    result.failureDetails.push(
      `Verification failed: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  return result;
}

export default verifyPurgeAt;