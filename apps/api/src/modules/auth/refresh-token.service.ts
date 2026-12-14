import crypto, { createCipheriv, createDecipheriv, randomBytes } from "crypto";
import mongoose, { ClientSession } from "mongoose";
import { Session, RefreshTokenRecovery } from "../../database";
import { config } from "../../config";
import { createAuthError } from "./auth.types";

const MAX_RETRIES = 3;
const RECOVERY_KEY = config.recoveryEncryptionKey;

export function generateRefreshToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export async function hashRefreshToken(token: string): Promise<string> {
  const buf = crypto.createHash("sha256").update(token).digest();
  return buf.toString("hex");
}

/**
 * Atomic rotation: revoke predecessor session, create successor session,
 * and create encrypted recovery record — all in one MongoDB transaction.
 *
 * Error handling per v7:
 * - TransientTransactionError: retry entire transaction with fresh state.
 * - UnknownTransactionCommitResult: retry commit on the same transaction.
 */
export async function rotateRefreshToken(
  oldTokenHash: string,
  userId: string,
  familyId: string
): Promise<{ newTokenHash: string; opaqueToken: string; sessionId: string }> {
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const session: ClientSession = await mongoose.startSession();
    try {
      session.startTransaction();

      // 1. Conditional claim: revoke predecessor only if still active and unexpired
      const predecessor = await Session.findOneAndUpdate(
        { refreshTokenHash: oldTokenHash, revoked: false, expiresAt: { $gt: new Date() } },
        { $set: { revoked: true, revokedReason: "rotation", revokedAt: new Date() } },
        { session, new: true }
      );

      if (!predecessor) {
        await session.abortTransaction();
        throw createAuthError(401, "INVALID_SESSION", "Session not found or already rotated");
      }

      // 2. Generate successor opaque token and hash
      const opaqueToken = generateRefreshToken();
      const newTokenHash = await hashRefreshToken(opaqueToken);

      // 3. Create successor session
      const successor = new Session({
        userId,
        familyId,
        refreshTokenHash: newTokenHash,
        rotatedFrom: oldTokenHash,
        expiresAt: new Date(Date.now() + config.refreshTokenTtlDays * 86400000),
        purgeAt: new Date(Date.now() + (config.refreshTokenTtlDays + 30) * 86400000),
        revoked: false,
      });
      await successor.save({ session });

      // 4. Create encrypted recovery record (encrypted successor opaque token)
      const enc = encryptOpaqueToken(opaqueToken);
      await RefreshTokenRecovery.create([
        {
          sourceTokenHash: oldTokenHash,
          successorTokenEncrypted: enc.ciphertext,
          iv: enc.iv,
          authTag: enc.authTag,
          expiresAt: new Date(Date.now() + config.recoveryWindowSeconds * 1000),
          used: false,
        },
      ], { session });

      // 5. Commit transaction
      await commitWithRetry(session);

      return {
        newTokenHash,
        opaqueToken,
        sessionId: successor._id.toString(),
      };
    } catch (err: unknown) {
      await session.abortTransaction().catch(() => {});

      if (isTransientTransactionError(err)) {
        continue;
      }
      if (isUnknownCommitResult(err)) {
        continue;
      }
      throw err;
    } finally {
      await session.endSession();
    }
  }

  throw createAuthError(503, "TRANSACTION_FAILED", "Authentication service temporarily unavailable");
}

/**
 * Recovery path: browser retried with old token after response was lost.
 * Consumes the encrypted recovery record and conditionally validates successor.
 */
export async function recoverRefreshToken(
  oldTokenHash: string
): Promise<{ opaqueToken: string; sessionId: string } | null> {
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const session: ClientSession = await mongoose.startSession();
    try {
      session.startTransaction();

      // 1. Conditional consume: claim unused, unexpired recovery record
      const recovery = await RefreshTokenRecovery.findOneAndUpdate(
        { sourceTokenHash: oldTokenHash, used: false, expiresAt: { $gt: new Date() } },
        { $set: { used: true } },
        { session, new: true }
      );

      if (!recovery) {
        await session.abortTransaction();
        return null;
      }

      // 2. Decrypt successor opaque token
      let opaqueToken: string;
      try {
        opaqueToken = decryptOpaqueToken({
          ciphertext: recovery.successorTokenEncrypted,
          iv: recovery.iv,
          authTag: recovery.authTag,
        });
      } catch {
        await session.abortTransaction();
        return null;
      }

      // 3. Conditional validate successor B: must be active and unexpired
      const newTokenHash = await hashRefreshToken(opaqueToken);
      const successor = await Session.findOneAndUpdate(
        { refreshTokenHash: newTokenHash, revoked: false, expiresAt: { $gt: new Date() } },
        { $set: { lastUsedAt: new Date() } },
        { session, new: true }
      );

      if (!successor) {
        await session.abortTransaction();
        return null;
      }

      // 4. Commit
      await commitWithRetry(session);

      return { opaqueToken, sessionId: successor._id.toString() };
    } catch (err: unknown) {
      await session.abortTransaction().catch(() => {});

      if (isTransientTransactionError(err)) {
        continue;
      }
      if (isUnknownCommitResult(err)) {
        continue;
      }
      throw err;
    } finally {
      await session.endSession();
    }
  }

  throw createAuthError(503, "TRANSACTION_FAILED", "Authentication service temporarily unavailable");
}

async function commitWithRetry(session: ClientSession): Promise<void> {
  let commitAttempts = 0;
  const maxCommitAttempts = 3;

  while (commitAttempts < maxCommitAttempts) {
    try {
      await session.commitTransaction();
      return;
    } catch (err: unknown) {
      commitAttempts++;
      if (isUnknownCommitResult(err) && commitAttempts < maxCommitAttempts) {
        continue;
      }
      throw err;
    }
  }
}

function isTransientTransactionError(err: unknown): boolean {
  if (err && typeof err === "object" && "name" in err) {
    return (err as { name?: string }).name === "TransientTransactionError";
  }
  return false;
}

function isUnknownCommitResult(err: unknown): boolean {
  if (err && typeof err === "object" && "name" in err) {
    return (err as { name?: string }).name === "UnknownTransactionCommitResult";
  }
  return false;
}

// ---- Encryption (AES-256-GCM) ----

function encryptOpaqueToken(plaintext: string): { ciphertext: string; iv: string; authTag: string } {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", RECOVERY_KEY, iv);
  cipher.setAAD(Buffer.from("collectra-recovery", "utf8"));
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertext: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
  };
}

function decryptOpaqueToken(params: {
  ciphertext: string;
  iv: string;
  authTag: string;
}): string {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    RECOVERY_KEY,
    Buffer.from(params.iv, "base64")
  );
  decipher.setAAD(Buffer.from("collectra-recovery", "utf8"));
  decipher.setAuthTag(Buffer.from(params.authTag, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(params.ciphertext, "base64")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}