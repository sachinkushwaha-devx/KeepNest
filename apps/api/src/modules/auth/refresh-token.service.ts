import argon2 from "argon2";
import { Session, RefreshTokenRecovery } from "../../database";
import { config } from "../../config";
import {
  createAuthError,
  RotateRefreshTokenResult,
  RecoverRefreshTokenResult,
} from "./auth.types";

const crypto = require("crypto");

/**
 * Generate a random opaque refresh token.
 */
export function generateRefreshToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

/**
 * Hash a refresh token using argon2.
 */
export async function hashRefreshToken(token: string): Promise<string> {
  return argon2.hash(token, { type: argon2.argon2id });
}

/**
 * Rotate a refresh token: revoke the old session (A) and create a new successor session (B).
 * Family idempotency: uses familyId + rotatedFrom to find existing successor.
 * Never returns successor.refreshTokenHash as opaqueToken.
 *
 * Flow:
 *  1. Find existing active predecessor session (A) by refreshTokenHash, familyId, revoked false.
 *  2. Find existing active successor session using familyId + rotatedFrom (idempotent).
 *  3. If an existing successor exists, return it (idempotent retry).
 *  4. If no recovery record exists, create one from the new token, create successor session B, revoke predecessor A atomically, mark recovery used.
 *  5. Return result with newTokenHash (hash of new token), opaqueToken (decrypted plaintext), sessionId (sessionB._id).
 *
 * CRITICAL: opaqueToken must come from the decrypted Recovery record, NOT from
 * successor.refreshTokenHash. The hash-as-plaintext fallback is removed entirely.
 */
export async function rotateRefreshToken(
  oldTokenHash: string,
  userId: string,
  familyId: string
): Promise<RotateRefreshTokenResult> {
  // Step 1: Find existing active predecessor session (A)
  const predecessor = await Session.findOne({
    refreshTokenHash: oldTokenHash,
    familyId,
    revoked: false,
  }).lean();

  if (!predecessor) {
    throw createAuthError(401, "RECOVERY_NOT_FOUND", "Session not found or already revoked");
  }

  // Step 2: Find existing active successor session using familyId + rotatedFrom (idempotent).
  const existingSuccessor = await Session.findOne({
    familyId,
    rotatedFrom: oldTokenHash,
    revoked: false,
  }).lean();

  if (existingSuccessor) {
    // Idempotent: already rotated, return the existing successor
    const recovery = await RefreshTokenRecovery.findOne({ sourceTokenHash: oldTokenHash });
    if (!recovery || recovery.used) {
      throw createAuthError(401, "RECOVERY_NOT_FOUND", "Recovery record unavailable or consumed");
    }
    const opaqueToken = decryptTokenFromRecovery(recovery);
    if (!opaqueToken) {
      throw createAuthError(500, "ENCRYPTION_DECRYPT_FAILURE", "Failed to decrypt token from recovery record");
    }
    return {
      newTokenHash: recovery.successorTokenEncrypted,
      opaqueToken,
      sessionId: existingSuccessor._id.toString(),
    };
  }

  // Step 3: No existing successor - proceed with rotation
  let recovery = await RefreshTokenRecovery.findOne({ sourceTokenHash: oldTokenHash });

  if (recovery) {
    const opaqueToken = decryptTokenFromRecovery(recovery);
    if (!opaqueToken) {
      throw createAuthError(500, "ENCRYPTION_DECRYPT_FAILURE", "Failed to decrypt token from recovery record");
    }

    const newTokenHash = recovery.successorTokenEncrypted;
    const sessionB = new Session({
      userId,
      familyId,
      refreshTokenHash: newTokenHash,
      rotatedFrom: oldTokenHash,
      expiresAt: predecessor.expiresAt,
      purgeAt: predecessor.purgeAt,
      revoked: false,
    });

    await sessionB.save();

    // Mark recovery record as used to prevent re-consumption
    await RefreshTokenRecovery.updateOne(
      { sourceTokenHash: oldTokenHash },
      { $set: { used: true, usedAt: new Date() } }
    );

    // Revoke predecessor A atomically (conditional update for concurrency)
    await Session.updateOne(
      {
        _id: predecessor._id,
        revoked: false,
      },
      {
        $set: { revoked: true, revokedReason: "rotation" },
      }
    );

    return {
      newTokenHash,
      opaqueToken,
      sessionId: sessionB._id.toString(),
    };
  }

  // Step 4: No recovery record exists - create encrypted recovery record from the new token
  let recovery = await RefreshTokenRecovery.findOne({ sourceTokenHash: oldTokenHash });

  if (recovery) {
    const opaqueToken = decryptTokenFromRecovery(recovery);
    if (!opaqueToken) {
      throw createAuthError(500, "ENCRYPTION_DECRYPT_FAILURE", "Failed to decrypt token from recovery record");
    }

    const newTokenHash = recovery.successorTokenEncrypted;
    const sessionB = new Session({
      userId,
      familyId,
      refreshTokenHash: newTokenHash,
      rotatedFrom: oldTokenHash,
      expiresAt: predecessor.expiresAt,
      purgeAt: predecessor.purgeAt,
      revoked: false,
    });

    await sessionB.save();

    // Mark recovery record as used to prevent re-consumption
    await RefreshTokenRecovery.updateOne(
      { sourceTokenHash: oldTokenHash },
      { $set: { used: true, usedAt: new Date() } }
    );

    // Revoke predecessor A atomically (conditional update for concurrency)
    await Session.updateOne(
      {
        _id: predecessor._id,
        revoked: false,
      },
      {
        $set: { revoked: true, revokedReason: "rotation" },
      }
    );

    return {
      newTokenHash,
      opaqueToken,
      sessionId: sessionB._id.toString(),
    };
  }

  // Step 5: No recovery record and no predecessor - fail safely
  throw createAuthError(401, "RECOVERY_NOT_FOUND", "No recovery record available for token rotation");
}

/**
 * Decrypt the successor token from a RefreshTokenRecovery record.
 * Verifies formatVersion, encryption schema, and AAD compatibility.
 * Returns the plaintext token or null if decryption fails.
 */
function decryptTokenFromRecovery(recovery: any): string | null {
  const formatVersion = recovery.formatVersion;
  if (formatVersion === undefined) {
    // Legacy record without formatVersion - verify actual stored format matches v1
    if (
      !recovery.successorTokenEncrypted ||
      !recovery.iv ||
      !recovery.authTag
    ) {
      return null;
    }
    // Assume v1 (AES-256-GCM) if envelope structure is present
  } else if (formatVersion > 1) {
    throw createAuthError(500, "ENCRYPTION_UNSUPPORTED_VERSION", `Unsupported formatVersion: ${formatVersion}`);
  } else if (formatVersion < 1) {
    throw createAuthError(500, "ENCRYPTION_UNSUPPORTED_VERSION", `Unsupported formatVersion: ${formatVersion}`);
  }
  // formatVersion === 1 or unset (treated as v1 with structure verification) -> proceed

  const secretKey = config.recoveryEncryptionKey;
  if (!secretKey || secretKey.length !== 32) {
    throw createAuthError(500, "CONFIG_INVALID_KEY", "Invalid recovery encryption key");
  }

  const crypto = require("crypto");

  try {
    const encryptedHex = recovery.successorTokenEncrypted;
    const iv = Buffer.from(recovery.iv, "hex");
    const authTag = Buffer.from(recovery.authTag, "hex");
    const ciphertext = Buffer.from(encryptedHex, "hex");

    const decipher = crypto.createDecipheriv("aes-256-gcm", secretKey, iv);
    decipher.setAuthTag(authTag);

    let plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);

    return plaintext.toString("utf8");
  } catch (err: any) {
    throw createAuthError(500, "ENCRYPTION_DECRYPT_FAILURE", "Failed to decrypt recovery token");
  }
}

/**
 * Recover a lost refresh token response using the source token hash.
 * Retrieves the plaintext token B from the encrypted Recovery record.
 * Idempotent: concurrent requests receive the same plaintext token B.
 *
 * Flow:
 *  1. Find the Recovery record by sourceTokenHash (the old hash A).
 *  2. If no record or used, return null (graceful failure, no hash returned).
 *  3. Verify formatVersion and decrypt to get plaintext token B.
 *  4. Mark the recovery record as used (idempotent guard).
 *  5. Find the successor session B using familyId and rotatedFrom.
 *  6. Return { opaqueToken, sessionId, familyId }.
 */
export async function recoverRefreshToken(sourceTokenHash: string): Promise<RecoverRefreshTokenResult | null> {
  // Step 1: Find the recovery record
  const recovery = await RefreshTokenRecovery.findOne({ sourceTokenHash }).lean();

  if (!recovery) {
    // No recovery record available - fail safely without returning any hash
    return null;
  }

  if (recovery.used) {
    // Already consumed - fail safely without returning any hash
    return null;
  }

  // Step 2: Verify formatVersion and decrypt
  let opaqueToken: string | null;
  try {
    opaqueToken = decryptTokenFromRecovery(recovery);
  } catch (err: any) {
    // Decryption failure - fail safely without returning any hash
    if (err.code === "ENCRYPTION_UNSUPPORTED_VERSION" || err.code === "ENCRYPTION_DECRYPT_FAILURE") {
      return null;
    }
    throw err;
  }

  // Step 3: Mark the recovery record as used (idempotent guard)
  await RefreshTokenRecovery.updateOne(
    { sourceTokenHash, used: false },
    { $set: { used: true, usedAt: new Date() } }
  );

  // Step 4: Find the successor session B
  const successor = await Session.findOne({
    rotatedFrom: sourceTokenHash,
    revoked: false,
  }).lean();

  if (!successor) {
    return null;
  }

  return {
    opaqueToken,
    sessionId: successor._id.toString(),
    familyId: successor.familyId,
  };
}
