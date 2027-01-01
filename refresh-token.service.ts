  import argon2 from "argon2";
import { Session, RefreshTokenRecovery } from "../../database";
import { config } from "../../config";
import mongoose from "mongoose";
import {
  createAuthError,
  RotateRefreshTokenResult,
  RecoverRefreshTokenResult,
} from "./auth.types";

const crypto = require("crypto");

/**
 * Encrypt a plaintext refresh token using AES-256-GCM with AAD.
 * Returns { ciphertextHex, ivHex, authTagHex }.
 */
function encryptTokenForRecovery(plaintextToken: string): {
  ciphertextHex: string;
  ivHex: string;
  authTagHex: string;
} {
  const secretKey = config.recoveryEncryptionKey;
  if (!secretKey || secretKey.length !== 32) {
    throw createAuthError(500, "CONFIG_INVALID_KEY", "Invalid recovery encryption key");
  }

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", secretKey, iv);

  // AAD: bind the ciphertext to the format version and key purpose
  const aad = Buffer.from("collectra-recovery-v1", "utf8");
  cipher.setAAD(aad);

  const ciphertext = Buffer.concat([
    cipher.update(Buffer.from(plaintextToken, "utf8")),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return {
    ciphertextHex: ciphertext.toString("hex"),
    ivHex: iv.toString("hex"),
    authTagHex: authTag.toString("hex"),
  };
}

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
 *  4. Generate new token B, hash it, encrypt it, create recovery record, create successor session B,
 *     revoke predecessor A â€” all atomically in a transaction.
 *  5. Return result with newTokenHash (hash of new token), opaqueToken (plaintext token B),
 *     sessionId (sessionB._id).
 *
 * CRITICAL: opaqueToken must be the plaintext token B, NOT successor.refreshTokenHash.
 * newTokenHash must be the argon2 hash of token B, NOT the encrypted ciphertext.
 *
 * Transaction retry behavior:
 *   - TransientTransactionError: retry the entire transaction.
 *   - UnknownTransactionCommitResult: retry commit only.
 */
export async function rotateRefreshToken(
  oldTokenHash: string,
  userId: string,
  familyId: string
): Promise<RotateRefreshTokenResult> {
  const session = await mongoose.startSession();

  // Helper: run the full rotation logic inside a transaction with retry logic.
  async function runRotation(): Promise<RotateRefreshTokenResult> {
    return await session.withTransaction(async () => {
      // Step 0: Check for existing successor first (idempotent retry case).
      // A previous rotation may have already revoked the predecessor, so we
      // must check for an existing successor before requiring the predecessor.
      const existingSuccessor = await Session.findOne({
        familyId,
        rotatedFrom: oldTokenHash,
        revoked: false,
      }).session(session).lean();

      if (existingSuccessor) {
        // Idempotent: already rotated, return the existing successor
        const recovery = await RefreshTokenRecovery.findOne({
          sourceTokenHash: oldTokenHash,
        }).session(session);
        if (!recovery || recovery.used) {
          throw createAuthError(401, "RECOVERY_NOT_FOUND", "Recovery record unavailable or consumed");
        }
        const opaqueToken = decryptTokenFromRecovery(recovery);
        if (!opaqueToken) {
          throw createAuthError(500, "ENCRYPTION_DECRYPT_FAILURE", "Failed to decrypt token from recovery record");
        }
        return {
          newTokenHash: existingSuccessor.refreshTokenHash,
          opaqueToken,
          sessionId: existingSuccessor._id.toString(),
        };
      }

      // Step 1: Find existing active predecessor session (A)
      const predecessor = await Session.findOne({
        refreshTokenHash: oldTokenHash,
        familyId,
        revoked: false,
      }).session(session).lean();

      if (!predecessor) {
        throw createAuthError(401, "RECOVERY_NOT_FOUND", "Session not found or already revoked");
      }

      // Step 1b: Check predecessor expiry
      if (predecessor.expiresAt && predecessor.expiresAt <= new Date()) {
        throw createAuthError(401, "EXPIRED_SESSION", "Session has expired");
      }

      // Step 2: No existing successor - generate new token B and rotate atomically
      const opaqueToken = generateRefreshToken();
      const newTokenHash = await hashRefreshToken(opaqueToken);

      // Encrypt the plaintext token B for the recovery record
      const encrypted = encryptTokenForRecovery(opaqueToken);

      // Create recovery record (sourceTokenHash = old token hash A)
      const recoveryRecord = new RefreshTokenRecovery({
        sourceTokenHash: oldTokenHash,
        successorTokenEncrypted: encrypted.ciphertextHex,
        iv: encrypted.ivHex,
        authTag: encrypted.authTagHex,
        expiresAt: new Date(Date.now() + config.recoveryWindowSeconds * 1000),
        used: false,
        formatVersion: 1,
      });
      await recoveryRecord.save({ session });

      // Create successor session B
      const sessionB = new Session({
        userId,
        familyId,
        refreshTokenHash: newTokenHash,
        rotatedFrom: oldTokenHash,
        expiresAt: predecessor.expiresAt,
        purgeAt: predecessor.purgeAt,
        revoked: false,
      });
      await sessionB.save({ session });

      // Revoke predecessor A atomically (conditional update for concurrency safety)
      const revokeResult = await Session.updateOne(
        {
          _id: predecessor._id,
          revoked: false,
        },
        {
          $set: { revoked: true, revokedReason: "rotation" },
        }
      ).session(session);

      if (revokeResult.matchedCount === 0) {
        // Predecessor was already revoked by a concurrent request â€” abort
        throw createAuthError(
          409,
          "CONFLICT",
          "Predecessor session already revoked by concurrent rotation"
        );
      }

      return {
        newTokenHash,
        opaqueToken,
        sessionId: sessionB._id.toString(),
      };
    });
  }

  // Execute with transaction retry logic.
  let lastError: unknown = null;
  const maxRetries = 3;
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      return await runRotation();
    } catch (err: any) {
      lastError = err;
      const errorName = err?.name ?? "";

      // TransientTransactionError: retry the entire transaction
      if (errorName === "TransientTransactionError") {
        continue;
      }
      // UnknownTransactionCommitResult: retry commit only (the transaction may have committed)
      if (errorName === "UnknownTransactionCommitResult") {
        continue;
      }
      // Non-transient errors: do not retry
      throw err;
    }
  }

  throw lastError;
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

  try {
    const encryptedHex = recovery.successorTokenEncrypted;
    const iv = Buffer.from(recovery.iv, "hex");
    const authTag = Buffer.from(recovery.authTag, "hex");
    const ciphertext = Buffer.from(encryptedHex, "hex");

    const decipher = crypto.createDecipheriv("aes-256-gcm", secretKey, iv);
    decipher.setAuthTag(authTag);

    // AAD must match exactly what was set during encryption
    const aad = Buffer.from("collectra-recovery-v1", "utf8");
    decipher.setAAD(aad);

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
 *  4. Find the successor session B using familyId and rotatedFrom.
 *  5. If no successor session, return null.
 *  6. Atomically mark the recovery record as used (used: false guard).
 *  7. Return { opaqueToken, sessionId, familyId }.
 *
 * Atomicity: the successor session is located before the recovery record is
 * marked as consumed. The `used: false` guard ensures concurrent consumers
 * cannot both succeed â€” exactly one will mark it used and return the token.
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

  if (!opaqueToken) {
    return null;
  }

  // Step 2b: Check recovery record expiry
  if (recovery.expiresAt && recovery.expiresAt <= new Date()) {
    return null;
  }

  // Step 3: Find the successor session B before marking recovery as used
  const successor = await Session.findOne({
    rotatedFrom: sourceTokenHash,
    revoked: false,
  }).lean();

  if (!successor) {
    return null;
  }

  // Step 4: Mark the recovery record as used (idempotent guard: only if not already used)
  const markResult = await RefreshTokenRecovery.updateOne(
    { sourceTokenHash, used: false },
    { $set: { used: true, usedAt: new Date() } }
  );

  if (markResult.matchedCount === 0) {
    // Another request consumed it first - return null gracefully
    return null;
  }

  return {
    opaqueToken,
    sessionId: successor._id.toString(),
    familyId: successor.familyId,
  };
}
