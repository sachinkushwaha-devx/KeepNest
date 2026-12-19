/**
 * Session TTL index provisioning gate.
 *
 * Creates the Session TTL index (idx_sessions_purgeAt_ttl_0) ONLY after
 * backfill and all verification conditions have passed. If verification
 * fails, the TTL index is NOT created.
 *
 * Keeps autoIndex disabled. Does not reintroduce schema-level automatic
 * TTL creation. Preserves existing Recovery TTL behavior.
 */

import { Session } from "../models/Session";

export interface TtlProvisionResult {
  created: boolean;
  skipped: boolean;
  reason: string;
}

/**
 * Provisions the Session TTL index on purgeAt.
 *
 * Only creates the index if the verification conditions have passed.
 * Uses the raw MongoDB driver via Mongoose's collection object.
 *
 * @param verificationPassed - Whether all verification conditions passed.
 * @returns TtlProvisionResult indicating whether the index was created.
 */
export async function provisionSessionTtl(
  verificationPassed: boolean
): Promise<TtlProvisionResult> {
  if (!verificationPassed) {
    return {
      created: false,
      skipped: true,
      reason: "Verification conditions not met; TTL index creation blocked",
    };
  }

  const indexName = "idx_sessions_purgeAt_ttl_0";

  try {
    // Check if the index already exists
    const existingIndexes = await Session.collection.indexes();
    const alreadyExists = existingIndexes.some(
      (idx) => idx.name === indexName
    );

    if (alreadyExists) {
      return {
        created: false,
        skipped: true,
        reason: "TTL index already exists",
      };
    }

    // Create the TTL index
    await Session.collection.createIndex({ purgeAt: 1 }, {
      expireAfterSeconds: 0,
      name: indexName,
    });

    return {
      created: true,
      skipped: false,
      reason: "TTL index created successfully",
    };
  } catch (err) {
    return {
      created: false,
      skipped: false,
      reason: `Failed to create TTL index: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export default provisionSessionTtl;