# Phase 3 Revised Execution Plan — Corrected (Final)

## Status and Scope

**No source code was changed. No dependencies were installed. No mutating commands were executed. Read-only inspection commands may have been run. No source files, dependencies, database records, or indexes were modified. Phase 1 and Phase 2 remain untouched.**

This document is a plan only. It stops here and awaits separate implementation approval.

---

## Section 0: Migration Lock Design (Corrected)

### 0.1 Atomic Lock Acquisition — Missing and Expired Locks

The migration script uses a dedicated `migration_locks` collection for distributed locking. Lock acquisition is atomic and handles both missing and expired locks:

**Missing lock (first acquisition):**
- `findOneAndUpdate({ migrationId, collectionName }, { $set: { holder: <process-id>, lockedAt: <now>, lockExpiry: <now + leaseMs> }, $setOnInsert: { createdAt: <now> } }, { upsert: true, returnDocument: "after" })`
- If no document exists, MongoDB inserts and returns the new document — lock acquired.

**Expired lock (stale holder crashed):**
- `findOneAndUpdate({ migrationId, collectionName, lockExpiry: { $lt: <now> } }, { $set: { holder: <process-id>, lockedAt: <now>, lockExpiry: <now + leaseMs>, fencedPreviousHolder: <previous-holder>, fencedAt: <now> } }, { returnDocument: "after" })`
- If the lock document exists and `lockExpiry` is in the past, the update atomically steals the lock and records the previous holder as fenced.

**Active lock (another process holds it):**
- The query filter `{ migrationId, collectionName, lockExpiry: { $lt: <now> } }` does not match. `findOneAndUpdate` returns `null`. Lock acquisition fails; the script exits and requires operator intervention or waits for expiry.

### 0.2 Lease Expiry and Heartbeat/Renewal

- **Lease duration (`leaseMs`):** 5 minutes (300,000 ms).
- **Heartbeat interval:** Every 30 seconds while the migration is actively running.
- **Renewal:** `findOneAndUpdate({ migrationId, collectionName, holder: <current-holder> }, { $set: { lockExpiry: <now + leaseMs>, lastHeartbeat: <now> } }, { returnDocument: "after" })`.
- Renewal only succeeds if the current holder still matches. If the holder has changed (lock was stolen), renewal returns `null` and the script stops immediately.
- If the process crashes, the lock expires automatically after `leaseMs` without requiring heartbeat.

### 0.3 Unique Migration Identity

- `migrationId`: `"session-purgeat-backfill-v1"`
- `collectionName`: `"sessions"`
- A unique index on `{ migrationId: 1, collectionName: 1 }` ensures only one lock document per migration/collection pair.

### 0.4 Fencing Token

- Each lock acquisition generates a monotonically increasing `fencingToken` (e.g., a timestamp-based UUID or an incrementing counter stored on the lock document).
- Every migration-state write (checkpoint update) includes the current `fencingToken`.
- Before applying a migration-state checkpoint, the script verifies that the lock document's current `fencingToken` matches the one used for that write. If they differ, the lock has been stolen; the script aborts immediately.
- This prevents an expired-lock holder whose lease has lapsed from continuing to write migration state after a new holder has taken over.

### 0.5 Safe Release by Current Lock Holder Only

- Release: `deleteOne({ migrationId, collectionName, holder: <current-holder>, fencingToken: <current-fencingToken> })`.
- The delete only succeeds if both `holder` and `fencingToken` match the current lock holder.
- If the process crashes before releasing, the lock expires via `lockExpiry` (Section 0.2) and can be acquired by another process after expiry.

### 0.6 Crash Recovery Without Relying Solely on Asynchronous TTL Deletion

- **Primary recovery:** Lock expiry via `lockExpiry` timestamp (Section 0.2). A crashed process's lock becomes stealable after `leaseMs`.
- **Secondary recovery:** The migration-state collection (Section 2.5) records checkpoints. On rerun, the script reads the last checkpoint and resumes or restarts from the last verified state — it does not assume the previous process completed any phase.
- **No TTL dependency:** The `migration_locks` collection does **not** use a MongoDB TTL index for lock expiry. Expiry is enforced application-side by comparing `lockExpiry < now` in the lock acquisition query. This avoids relying on MongoDB's asynchronous TTL monitor (typically every 60 seconds) for correctness.

### 0.7 Distinction from Ordinary Application Data

- Collection name `migration_locks` and `migration_state` are prefixed to avoid collision with application collections (`sessions`, `users`, etc.).
- Application code (`auth.controller.ts`, `refresh-token.service.ts`, etc.) never reads or writes `migration_locks` or `migration_state`.
- Unique index on `{ migrationId: 1, collectionName: 1 }` in both collections prevents accidental duplicate records.

---

## Section 1: Concurrent Transaction Model — Corrected

### 1.1 Both Possible Outcomes for Concurrent Recovery Record Consumption

When two concurrent transactions (T1 and T2) attempt to consume the same `RefreshTokenRecovery` record via a conditional update, there are exactly two possible outcomes. Neither is guaranteed absent.

**Outcome A — Conditional update returns no match (logical no-match)**
- T1's `findOneAndUpdate({ sourceTokenHash, used: false, expiresAt: { $gt: now } }, { $set: { used: true } })` matches and consumes the record.
- T2's identical conditional update matches nothing because `used` is now `true`. `findOneAndUpdate` returns `null`. No exception is thrown by MongoDB.

**Outcome B — MongoDB raises a transient transaction/write-conflict error**
- Both T1 and T2 attempt to write to the same document within their transactions.
- MongoDB detects a write-write conflict and raises a transient error (`TransientTransactionError` or a write-conflict error code).
- MongoDB aborts the affected transaction.

### 1.2 Idempotent Recovery Lookup and Decision Flow (Corrected)

The previous plan's query `findOne({ sourceTokenHash, used: false, expiresAt: { $gt: now } })` incorrectly filtered out already-consumed records, making idempotent recovery impossible. The corrected flow is:

1. **Read the recovery record by `sourceTokenHash`, without filtering out `used: true`.**
   - Query: `RefreshTokenRecovery.findOne({ sourceTokenHash })` inside a transaction/session.
   - Do not add `used: false` to this initial read. The record may already be consumed.

2. **If the record is missing or expired (`expiresAt <= now`), return 401.**
   - Missing: no document with that `sourceTokenHash` exists.
   - Expired: document exists but `expiresAt` is in the past.
   - Distinguish this from a consumed-but-unexpired record (see steps 3 and 6).

3. **If the initial read finds `used === true` and `expiresAt > now`, follow the idempotent recovery path immediately within the current transaction.**
   - Do **not** unnecessarily abort and start a fresh transaction.
   - Decrypt the stored successor using the recovery record's `formatVersion`.
   - Conditionally update the successor Session in the same transaction, matching:
     - `refreshTokenHash` (derived from the decrypted opaque token)
     - `revoked: false`
     - `expiresAt: { $gt: now }`
   - Update `lastUsedAt` as the transactional write.
   - If the conditional update matches **no document**, treat the successor as invalid, verify the current state, and return 401.
   - **Commit the recovery transaction before returning the successor token.**

4. **If `used === false`, attempt conditional consumption.**
   - `findOneAndUpdate({ sourceTokenHash, used: false, expiresAt: { $gt: now } }, { $set: { used: true } }, { session, new: true })`.

5. **If the conditional update succeeds, continue normal recovery.**
   - Decrypt successor opaque token using the recovery record's stored `formatVersion`.
   - **Conditionally update the successor Session in the same transaction**, matching:
     - `refreshTokenHash` (derived from the decrypted opaque token)
     - `revoked: false`
     - `expiresAt: { $gt: now }`
   - **Update `lastUsedAt`** as the transactional write.
   - If the conditional update matches **no document**, treat the successor as invalid, verify the current state, and return 401.
   - If a concurrent logout causes a write conflict, **abort and retry the complete transaction** with a fresh session and fresh reads.
   - **Commit the recovery transaction before returning the successor token.**

6. **If the conditional update returns no match (another transaction consumed the record), abort the original transaction and perform a fresh transaction/read.**
   - The no-match means another transaction set `used: true` between the initial read and the conditional update.
   - Abort the original transaction. Start a fresh session and fresh transaction.
   - This is **not** an infrastructure failure; do not consume transient retry budget for this logical outcome alone.
   - On the fresh read, the record should now show `used === true`; follow the idempotent recovery path as defined in step 3.

7. **If the fresh read shows the record remains unused, missing, or expired, handle according to the verified state.**
   - Unused: retry conditional consumption (loop within retry limit).
   - Missing/expired: return 401.
   - Do not assume every no-match means another request consumed it.

**Distinguishing no-match from missing/expired:**
- **No-match (race):** The record exists, `used === true`, `expiresAt > now`. The initial read found it; the conditional update failed because it was consumed concurrently. This is an idempotent-recovery opportunity.
- **Missing/expired:** No document exists for that `sourceTokenHash`, or the document's `expiresAt <= now`. This is a terminal 401 condition.

### 1.3 One Consistent Rule for Conditional No-Match (Both Paths)

| Condition | Action | HTTP Result | Consumes Transient Retry Budget? |
|---|---|---|---|
| Initial read finds `used === true` and unexpired | Follow idempotent path in current transaction (no abort, no fresh transaction) | 200 (return successor) | No |
| Conditional no-match, record consumed and successor active (normal path) | Abort original txn, fresh read, conditional successor update, idempotent path | 200 (return successor) | No |
| Conditional no-match, record missing/expired or successor invalid | Abort txn, fresh read, verify state | 401 | No |
| Transient write-conflict error | Abort txn, retry complete txn with fresh session/reads (within `MAX_RETRIES`) | 503 if exhausted | Yes |
| Unknown commit result | Retry commit on same session (within `maxCommitAttempts`); do not abort claiming rollback | 503 with unknown classification if exhausted | Yes (commit retries) |

- A conditional no-match is **not automatically a 401**.
- A conditional no-match is **not an infrastructure failure**.
- Do not consume transient retry budget for logical no-matches; use the idempotent recovery path instead.
- Never return the successor solely because the recovery record was previously consumed; the successor session must be conditionally updated and validated on every fresh attempt.
- A read-only successor validation does **not** provide the same concurrency guarantee as a conditional write.
- Both the normal recovery path (`used === false` consumed in this transaction) and the idempotent path (`used === true` consumed by another transaction or found initially) must perform the identical conditional successor update before committing.

### 1.4 Unknown Transaction Commit Outcome — Corrected Handling

An unknown commit result (`UnknownTransactionCommitResult`) means the transaction **may already have committed**. It is unsafe to assume it rolled back.

Required behavior:

1. **Retry `commitTransaction()` on the same session/transaction** for `UnknownTransactionCommitResult`, within the configured `maxCommitAttempts` (e.g., 3).
2. **Do not rerun the transaction mutation** merely because the commit outcome is unknown. The mutations were already sent; only the commit acknowledgment is uncertain.
3. **If commit outcome remains unknown after retries**, return HTTP 503 with an explicit internal outcome-unknown classification (e.g., error code `TRANSACTION_COMMIT_UNKNOWN`).
4. **Do not call `abortTransaction()` and claim or assume that it rolled back** after an unresolved commit outcome.
5. **Do not claim rollback or known abort.** Session cleanup (`endSession()`) must not imply the unknown transaction was rolled back.
6. **Keep this distinct from `TransientTransactionError`:** for transient errors, the entire transaction can be retried using a fresh session after abort. For unknown commit results, do not restart the mutation; only retry the commit acknowledgment.

### 1.5 HTTP 503 Mapping and Retry Limits

- `MAX_RETRIES = 3` for the outer transaction loop (transient write conflicts).
- `maxCommitAttempts = 3` for `commitWithRetry` (unknown commit outcomes).
- Exhausted transient retries → `createAuthError(503, "TRANSACTION_FAILED", "Authentication service temporarily unavailable")`.
- Exhausted unknown-commit retries → HTTP 503 with explicit unknown-classification code; do not present as a confirmed abort.
- Known-abort / idempotent recovery outcomes → 200 or 401 based on verified state; never 503.
- Missing/expired recovery record or invalid successor → 401; no retry.

### 1.6 Integration Tests Required

**Test A1 — Initially consumed recovery record (deterministic service-boundary)**
- Seed a recovery record with `used: true` and a future `expiresAt`.
- Invoke `recoverRefreshToken`.
- Verify the service follows the idempotent path directly in the current transaction.
- Verify the service does **not** unnecessarily abort and start another transaction.
- Verify the successor Session is conditionally updated (`refreshTokenHash`, `revoked: false`, `expiresAt: { $gt: now }`, `lastUsedAt`) and the transaction commits before the successor is returned.

**Test A2 — Conditional consumption logical no-match (deterministic service-boundary)**
- Arrange for the initial read to return `used: false`.
- Arrange for the conditional consumption operation (`findOneAndUpdate` with `used: false`) to return no match.
- Make the subsequent fresh transaction/read return the same record with `used: true` and a future `expiresAt`.
- Verify the service aborts the original transaction, starts a fresh transaction with fresh reads, follows the idempotent recovery path, conditionally updates the successor Session, commits, and returns the successor.
- Verify this logical no-match does **not** consume the transient write-conflict retry budget.
- Do not rely on MongoDB concurrency timing to force a logical no-match; this is a deterministic repository/service-boundary test.

**Test B — Real concurrent MongoDB transactions (write-conflict handling)**
- Start two concurrent `recoverRefreshToken` calls against the same recovery record using real concurrent MongoDB transactions.
- Do **not** require the second transaction's conditional update to return `null`; MongoDB may instead produce a write conflict and abort one transaction.
- Verify whichever transaction is aborted or loses the race:
  - Aborts the current transaction.
  - Retries the complete transaction with a fresh session and fresh reads.
  - Reaches a correct final outcome (200 with successor, or 401 if successor invalid).
- Verify that if the second transaction begins after the first commits, its initial read may already see `used: true`, and it correctly follows the idempotent recovery path (as in Test A1).
- Verify retry limit exhaustion maps to HTTP 503.
- Preserve the existing production behavior for both logical no-match and transient write-conflict outcomes.

**Test C — Actual transient write-conflict/retry behavior**
- Force a write-write conflict on the same recovery record between two concurrent transactions.
- Verify one transaction receives a transient/write-conflict error.
- Verify the losing request aborts, retries the complete transaction with a fresh session and fresh reads, and either succeeds or returns the correct outcome.
- Verify retry limit exhaustion maps to HTTP 503.

**Test D — Exhausted unknown commit outcome reported as unknown, not confirmed abort**
- Simulate `UnknownTransactionCommitResult` during `commitTransaction()`.
- Verify `commitTransaction()` is retried on the same session within `maxCommitAttempts`.
- Verify the transaction mutation is **not** rerun.
- Verify that after exhaustion, the outcome is reported as HTTP 503 with an explicit unknown classification.
- Verify the result is **not** treated as a confirmed abort/rollback.

**Test E — Concurrent idempotent recovery and logout (real MongoDB transactions)**
- Start T1 (idempotent recovery) and T2 (logout) against the same successor session concurrently.
- **Ordering A — Logout commits first:** T2 revokes the successor (`revoked: true`). T1's conditional successor update matches no document (`revoked: false` fails). T1 returns 401.
- **Ordering B — Recovery commits first:** T1 conditionally updates `lastUsedAt` on the active successor and commits. T2 may revoke the successor afterward; recovery already returned the token.
- Verify both orderings produce correct final HTTP behavior (401 when revoked first, 200 when recovery commits first).

**Test F — Concurrent logout versus normal recovery**
- Start T1 (normal recovery: `used === false`, successful conditional consumption) and T2 (logout) against the same successor session concurrently.
- T1 consumes the recovery record, then conditionally updates the successor Session (`revoked: false`, `expiresAt: { $gt: now }`, `lastUsedAt`).
- T2 attempts to revoke the same successor session (`revoked: false` → `revoked: true`).
- If T2 commits first: T1's conditional successor update matches no document; T1 returns 401.
- If T1 commits first: T1 returns 200 with successor; T2 may revoke afterward.
- Verify both orderings produce correct final HTTP behavior.
- Verify a read-only successor validation is **not** used as a substitute for the conditional write.

---

## Section 2: Complete Production Index Provisioning

### 2.1 Complete Index Inventory — All Models

Shared index definitions are the single source of truth for both production provisioning and test setup. Every existing model index from Phase 1/Phase 2 is preserved, plus Phase 3 additions.

**User collection:**

| # | Key Pattern | Options | Deterministic Name | Source | Supports Query |
|---|---|---|---|---|---|
| U1 | `{ email: 1 }` | `{ unique: true }` | `idx_users_email_unique` | Phase 1/2 (existing) | Unique email lookup, `findByEmail` |

**Collection collection:**

| # | Key Pattern | Options | Deterministic Name | Source | Supports Query |
|---|---|---|---|---|---|
| C1 | `{ userId: 1, createdAt: -1 }` | `{}` | `idx_collections_userId_createdAt` | Phase 1/2 (existing) | User-scoped collection queries sorted by creation |
| C2 | `{ parentId: 1 }` | `{}` | `idx_collections_parentId_1` | Phase 1/2 (existing) | Nested collection traversal |
| C3 | `{ userId: 1, parentId: 1 }` | `{}` | `idx_collections_userId_parentId` | Phase 1/2 (existing) | Compound user + parent queries |

**SavedItem collection:**

| # | Key Pattern | Options | Deterministic Name | Source | Supports Query |
|---|---|---|---|---|---|
| SI1 | `{ userId: 1, capturedAt: -1 }` | `{}` | `idx_savedItems_userId_capturedAt` | Phase 1/2 (existing) | User-scoped saved-item queries sorted by capture |
| SI2 | `{ userId: 1, platform: 1 }` | `{}` | `idx_savedItems_userId_platform` | Phase 1/2 (existing) | Platform filtering per user |
| SI3 | `{ userId: 1, contentType: 1 }` | `{}` | `idx_savedItems_userId_contentType` | Phase 1/2 (existing) | Content-type filtering per user |
| SI4 | `{ userId: 1, tags: 1 }` | `{}` | `idx_savedItems_userId_tags` | Phase 1/2 (existing) | Tag queries per user |
| SI5 | `{ collectionIds: 1 }` | `{}` | `idx_savedItems_collectionIds` | Phase 1/2 (existing) | Collection membership queries |

**Integration collection:**

| # | Key Pattern | Options | Deterministic Name | Source | Supports Query |
|---|---|---|---|---|---|
| I1 | `{ userId: 1 }` | `{}` | `idx_integrations_userId_1` | Phase 1/2 (existing) | User-scoped integration queries |
| I2 | `{ userId: 1, platform: 1 }` | `{ unique: true }` | `idx_integrations_userId_platform_unique` | Phase 1/2 (existing) | Unique user + platform combination |

**SyncEvent collection:**

| # | Key Pattern | Options | Deterministic Name | Source | Supports Query |
|---|---|---|---|---|---|
| SE1 | `{ userId: 1, createdAt: -1 }` | `{}` | `idx_syncEvents_userId_createdAt` | Phase 1/2 (existing) | User-scoped event lookup sorted by creation |
| SE2 | `{ eventId: 1 }` | `{ unique: true }` | `idx_syncEvents_eventId_unique` | Phase 1/2 (existing) | Idempotency — prevent duplicate event processing |
| SE3 | `{ userId: 1, eventId: 1 }` | `{}` | `idx_syncEvents_userId_eventId` | Phase 1/2 (existing) | Compound user + event lookup |
| SE4 | `{ status: 1, createdAt: 1 }` | `{}` | `idx_syncEvents_status_createdAt` | Phase 1/2 (existing) | Status-based queries |

**Session collection (Phase 2 existing + Phase 3 additions):**

| # | Key Pattern | Options | Deterministic Name | Source | Supports Query |
|---|---|---|---|---|---|
| S1 | `{ userId: 1 }` | `{}` | `idx_sessions_userId_1` | Phase 1/2 (existing) | User-scoped session queries |
| S2 | `{ familyId: 1 }` | `{}` | `idx_sessions_familyId_1` | Phase 1/2 (existing) | Token-family session queries |
| S3 | `{ refreshTokenHash: 1 }` | `{ unique: true }` | `idx_sessions_refreshTokenHash_unique` | Phase 1/2 (existing) | Unique refresh token lookup |
| S4 | `{ rotatedFrom: 1 }` | `{ unique: true, partialFilterExpression: { rotatedFrom: { $type: "string" } } }` | `idx_sessions_rotatedFrom_unique_partial` | Phase 3 (new) | Rotation chain walking — one successor per predecessor |
| S5 | `{ expiresAt: 1 }` | `{}` | `idx_sessions_expiresAt_1` | Phase 1/2 (existing) | Session expiry validation queries |
| S6 | `{ purgeAt: 1 }` | `{ expireAfterSeconds: 0 }` | `idx_sessions_purgeAt_ttl_0` | Phase 3 (TTL gated) | Background TTL cleanup — created only after Stage 2 verification |

**RefreshTokenRecovery collection (Phase 2 existing):**

| # | Key Pattern | Options | Deterministic Name | Source | Supports Query |
|---|---|---|---|---|---|
| R1 | `{ sourceTokenHash: 1 }` | `{ unique: true }` | `idx_recovery_sourceTokenHash_unique` | Phase 1/2 (existing) | All lookups by `sourceTokenHash` (conditional consume, idempotent read). Ensures one recovery record per source token. |
| R2 | `{ expiresAt: 1 }` | `{ expireAfterSeconds: 0 }` | `idx_recovery_expiresAt_ttl_0` | Phase 1/2 (existing) | Background TTL cleanup of expired recovery records. Application logic still validates `expiresAt > now` before consuming; TTL is cleanup only. |

**Preservation guarantee:** All Phase 1/2 indexes (U1–SE4, S1–S3, S5, R1–R2) are retained exactly as defined in the existing model schemas. No existing index is removed, renamed, or structurally altered. Phase 3 additions are S4 (new `rotatedFrom` partial unique index) and S6 (TTL index on `purgeAt`, gated behind Stage 2 verification).

**Do not invent unnecessary indexes.** A compound index on `{ sourceTokenHash, used, expiresAt }` is not required because `sourceTokenHash` is unique and selective enough.

### 2.3 Structural Index Compatibility (Clarified)

**Structural compatibility** is defined by exact equality of:

- Exact key pattern and key order.
- Exact `unique` setting.
- Exact `partialFilterExpression`.
- Exact `expireAfterSeconds` for TTL indexes.
- Relevant `collation` setting.
- Relevant `sparse` setting.

**Index name is informational** when the structural definition is otherwise compatible.

**Behavior:**
- A structurally compatible index with a **different name** must be **accepted and logged**. Do not drop or recreate it solely to standardize its name.
- An **incompatible index** (any structural attribute differs) must cause a **clear provisioning failure** and require operator intervention. Do not silently drop or replace it.

### 2.4 Collection Index Provisioning Specification (All Models)

| Collection | # | Key Pattern | Options | Deterministic Name | Source | Incompatible Detection & Handling |
|---|---|---|---|---|---|---|
| users | U1 | `{ email: 1 }` | `{ unique: true }` | `idx_users_email_unique` | Phase 1/2 | Non-unique email index or duplicate data → flag; require operator resolution |
| collections | C1 | `{ userId: 1, createdAt: -1 }` | `{}` | `idx_collections_userId_createdAt` | Phase 1/2 | Different key pattern/order/options → flag |
| collections | C2 | `{ parentId: 1 }` | `{}` | `idx_collections_parentId_1` | Phase 1/2 | Different key pattern/options → flag |
| collections | C3 | `{ userId: 1, parentId: 1 }` | `{}` | `idx_collections_userId_parentId` | Phase 1/2 | Different key pattern/options → flag |
| savedItems | SI1 | `{ userId: 1, capturedAt: -1 }` | `{}` | `idx_savedItems_userId_capturedAt` | Phase 1/2 | Different key pattern/order/options → flag |
| savedItems | SI2 | `{ userId: 1, platform: 1 }` | `{}` | `idx_savedItems_userId_platform` | Phase 1/2 | Different key pattern/options → flag |
| savedItems | SI3 | `{ userId: 1, contentType: 1 }` | `{}` | `idx_savedItems_userId_contentType` | Phase 1/2 | Different key pattern/options → flag |
| savedItems | SI4 | `{ userId: 1, tags: 1 }` | `{}` | `idx_savedItems_userId_tags` | Phase 1/2 | Different key pattern/options → flag |
| savedItems | SI5 | `{ collectionIds: 1 }` | `{}` | `idx_savedItems_collectionIds` | Phase 1/2 | Different key pattern/options → flag |
| integrations | I1 | `{ userId: 1 }` | `{}` | `idx_integrations_userId_1` | Phase 1/2 | Different key pattern/options → flag |
| integrations | I2 | `{ userId: 1, platform: 1 }` | `{ unique: true }` | `idx_integrations_userId_platform_unique` | Phase 1/2 | Non-unique or different key pattern → flag |
| syncEvents | SE1 | `{ userId: 1, createdAt: -1 }` | `{}` | `idx_syncEvents_userId_createdAt` | Phase 1/2 | Different key pattern/order/options → flag |
| syncEvents | SE2 | `{ eventId: 1 }` | `{ unique: true }` | `idx_syncEvents_eventId_unique` | Phase 1/2 | Non-unique or different key → flag |
| syncEvents | SE3 | `{ userId: 1, eventId: 1 }` | `{}` | `idx_syncEvents_userId_eventId` | Phase 1/2 | Different key pattern/options → flag |
| syncEvents | SE4 | `{ status: 1, createdAt: 1 }` | `{}` | `idx_syncEvents_status_createdAt` | Phase 1/2 | Different key pattern/order/options → flag |
| sessions | S1 | `{ userId: 1 }` | `{}` | `idx_sessions_userId_1` | Phase 1/2 | Different key pattern/options → flag |
| sessions | S2 | `{ familyId: 1 }` | `{}` | `idx_sessions_familyId_1` | Phase 1/2 | Different key pattern/options → flag |
| sessions | S3 | `{ refreshTokenHash: 1 }` | `{ unique: true }` | `idx_sessions_refreshTokenHash_unique` | Phase 1/2 | Non-unique or duplicate data → flag; require operator resolution |
| sessions | S4 | `{ rotatedFrom: 1 }` | `{ unique: true, partialFilterExpression: { rotatedFrom: { $type: "string" } } }` | `idx_sessions_rotatedFrom_unique_partial` | Phase 3 | Missing/different partial filter or unique → flag |
| sessions | S5 | `{ expiresAt: 1 }` | `{}` | `idx_sessions_expiresAt_1` | Phase 1/2 | TTL options on `expiresAt` → flag as incompatible |
| sessions | S6 | `{ purgeAt: 1 }` | `{ expireAfterSeconds: 0 }` | `idx_sessions_purgeAt_ttl_0` | Phase 3 | Non-TTL or different `expireAfterSeconds` → flag |
| refreshTokenRecovery | R1 | `{ sourceTokenHash: 1 }` | `{ unique: true }` | `idx_recovery_sourceTokenHash_unique` | Phase 1/2 | Non-unique or duplicate data → flag; require operator resolution |
| refreshTokenRecovery | R2 | `{ expiresAt: 1 }` | `{ expireAfterSeconds: 0 }` | `idx_recovery_expiresAt_ttl_0` | Phase 1/2 | Non-TTL or different `expireAfterSeconds` → flag |

**Preservation guarantee:** All Phase 1/2 indexes (U1–SE4, S1–S3, S5, R1–R2) are retained exactly as defined in the existing model schemas. No existing index is removed, renamed, or structurally altered. Phase 3 additions are S4 (new `rotatedFrom` partial unique index) and S6 (TTL index on `purgeAt`, gated behind Stage 2 verification).

**Do not invent unnecessary indexes.** A compound index on `{ sourceTokenHash, used, expiresAt }` is not required because `sourceTokenHash` is unique and selective enough.

### 2.5 Explicit, Repeatable Production Provisioning Entry Point

**Path:** `apps/api/src/database/migrations/ensure-session-indexes.ts`

This is the single production index provisioning entry point. It:

1. Connects to the production MongoDB URI from `config.databaseUrl`.
2. Acquires the distributed migration lock (Section 0) before proceeding.
3. For each required index (all collections in Section 2.4), calls `db.collection.indexes()` to enumerate existing indexes.
4. Compares each expected index against existing indexes using structural compatibility. Index name is informational.
5. **Creates** missing indexes via `db.collection.createIndex(keyPattern, options)`.
6. **Verifies** structurally matching indexes and skips them (even if the name differs; log the difference).
7. **Handles incompatible indexes:** logs a warning, throws a `ProvisioningError`, does **not** drop/replace/rewrite.
8. **Exits non-zero** on any incompatible index.
9. **Preserves existing data:** never silently drops, replaces, or rewrites indexes.
10. Releases the migration lock (Section 0.5) on completion or failure.

**Session TTL index gating (index S6):** The script must **not** create the `{ purgeAt: 1 }` TTL index until Stage 2 backfill and verification completed successfully. Stage 1 creates all non-TTL indexes only. The TTL index creation call is gated behind the Stage 2 verification result and is **not** reachable from any Stage 1 code path.

**Already-existing Session TTL index — Case A vs Case B:**

- **Case A — Existing TTL index with no verified migration record:**
  - Treat as potentially unsafe. Stop provisioning immediately. Do **not** begin backfill or unset operations while the TTL index is active.
  - Do **not** accept a TTL-monitor race window as safe.
  - Require explicit, auditable operator intervention to remove it. Not a silent drop by the script.
  - Verify the TTL index is **absent** before Stage 2 backfill begins.
  - After operator confirms removal, run Stage 2 backfill and verification (Section 4.4), then recreate the TTL index only after successful verification.
  - Report that documents deleted before removal cannot be recovered.
  - If the index cannot safely be removed, stop and require operator intervention.

- **Case B — Existing TTL index with a verified migration record:**
  - Accept only if a durable migration record proves backfill and all three verification conditions completed successfully **before** TTL index creation.
  - Verify the existing TTL index's structural definition against `{ purgeAt: 1 }, { expireAfterSeconds: 0 }`.
  - If structurally compatible **and** migration record valid, accept and continue idempotent provisioning.
  - If incompatible or migration record missing/invalid, stop and require operator intervention.
  - Never infer successful migration merely from the TTL index's existence.

**Durable migration-state mechanism:**

The script maintains a durable, auditable migration record in the `migration_state` collection (Section 0) containing:

- **Identity:** migration ID (`session-purgeat-backfill-v1`), collection (`sessions`), target TTL index name.
- **Version:** schema version of the record format.
- **State machine:** `started`, `backfill_in_progress`, `backfill_complete`, `verification_complete`, `ttl_index_created`, `completed`, `failed`.
- **Timestamps:** `started_at`, `backfill_started_at`, `backfill_completed_at`, `verification_completed_at`, `ttl_index_created_at`, `completed_at`.
- **Counts:** `documents_inspected`, `purgeat_backfilled`, `purgeat_unset`, `operator_review_flagged`.
- **Verification evidence:** Conditions 1–3 verification result, query used, timestamp, `all_conditions_passed` boolean.
- **Checkpoint proofs:** each state transition records the checkpoint reached.

**Migration-state recovery table:**

| Recorded state | TTL index state | Required rerun behavior |
|---|---|---|
| No migration record | Absent | Start migration from `started`. |
| No migration record | Present | Stop; require operator intervention (Case A). Do not treat TTL index as proof of migration. |
| `started` / `backfill_in_progress` | Absent | Resume backfill from last checkpoint or restart safely; do not skip verification. |
| `backfill_complete` | Absent | Re-run all verification (Conditions 1–3) before TTL creation. `backfill_complete` alone does **not** prove verification passed. |
| `verification_complete` | Absent | Revalidate Conditions 1–3, then create TTL index. |
| `verification_complete` / `ttl_index_created` | Present | Verify durable verification evidence and exact TTL structure; finalize to `completed` without dropping/recreating index. |
| `completed` | Present | Accept only if migration record and TTL structure both verify; continue idempotent provisioning. |
| `completed` | Absent | Revalidate Conditions 1–3 before recreating TTL; then finalize migration state. |
| `failed` | Absent | Inspect the last durable checkpoint, verify the current database state, and safely resume or restart backfill and verification. Never assume verification passed. |
| `failed` | Present | Stop and require operator investigation unless independently verifiable durable evidence proves that all three conditions passed before TTL creation and the TTL index is structurally compatible. |

**Which checkpoint proves backfill and verification completed before TTL creation:**
The `verification_complete` state (with `all_conditions_passed: true` and verifiable Conditions 1–3 evidence) is the checkpoint. `backfill_complete` alone is **not** sufficient.

**`failed` state restriction:** A `failed` state must never be treated as equivalent to `verification_complete` or `completed`. It always requires the checkpoint-specific recovery behavior above before any TTL index creation or acceptance.

**How interrupted writes are detected and recovered:**
- Each checkpoint is written as a durable record before proceeding to the next phase.
- If stopped after backfill verification but before TTL creation: rerun finds `verification_complete`, revalidates Conditions 1–3, then creates TTL index.
- If stopped after TTL creation but before final completion: rerun finds `verification_complete` + present TTL index, verifies TTL structure and evidence, finalizes to `completed` without dropping/recreating.
- If no migration record exists and a TTL index is present: stop, require operator intervention (Case A).
- Partial records are never treated as proof of successful migration; resume from last verified checkpoint or restart safely.

**Configuration requirements:**
- `autoIndex: false` must be set in `mongoose.connect()` options (currently `autoIndex: true` in `connection.ts` — to be changed during implementation).
- Do **not** rely on `Model.init()` to create indexes in production.
- Do not claim unverified deployment scripts already exist. This migration script must be created as part of Phase 3 implementation.

**Test setup:** `apps/api/src/database/__tests__/setup.ts` must invoke the same index definitions (Section 2.4) so test indexes match production exactly. Test setup creates indexes directly against the in-memory test database — no backfill, no migration-state logic, no TTL gate.

---

## Section 3: `purgeAt` Lifecycle Definition

### 3.1 Pre-Migration Deployment Prerequisite

Before running production backfill and verification:

1. Implement and deploy all Session creation paths so every new Session receives `purgeAt = expiresAt + 30 days` (Section 3.2).
2. Verify registration, login, refresh-token rotation, and every other Session creation path use this rule in deployed code.
3. Ensure all running API instances use the updated code before starting production backfill.
4. If deployment cannot guarantee this, require a controlled write pause or explicitly defined mechanism preventing unprotected Session creation during migration.
5. Run backfill and verification only after this prerequisite is satisfied.
6. Application-level `expiresAt` and `revoked` checks remain independent of TTL cleanup.

**How the migration prevents a Session created during the scan from escaping backfill and verification:**
- A normal collection scan alone does **not** guarantee safety with concurrent writes. A Session created after the script scans its `_id` but before TTL index creation could lack valid `purgeAt`.
- Primary protection: the deployment prerequisite ensures every Session created after deployment receives `purgeAt = expiresAt + 30 days` at creation time, so even if created during the scan, it already satisfies Condition 1.
- If the deployment prerequisite cannot be met, a controlled write pause or equivalent mechanism must prevent unprotected Session creation during the migration window.
- After backfill, verification, and TTL index creation, any subsequently created Session (by updated code) has valid `purgeAt` and is not a deletion candidate until past retention.

### 3.2 When a Session Receives `purgeAt`

`purgeAt` is assigned at **session creation** for every Session creation path:

| Creation Path | Location | `purgeAt` Formula |
|---|---|---|
| Registration | `auth.controller.ts` `register` | `expiresAt + 30 days` |
| Login | `auth.controller.ts` `login` | `expiresAt + 30 days` |
| Refresh-token rotation | `refresh-token.service.ts` `rotateRefreshToken` successor Session | `expiresAt + 30 days` |
| Any other Session creation path | All `new Session(...)` instantiations | `expiresAt + 30 days` |

### 3.3 Basis for `purgeAt` (Corrected)

- **New sessions:** `purgeAt = expiresAt + 30 days`, where `expiresAt` is the session's actual assigned expiry. Guarantees `purgeAt > expiresAt` by exactly 30 days, so an active Session is never deleted by TTL before its `expiresAt`.
- **Do not reconstruct historical expiry from current configuration.** Existing sessions may have been created under an older `refreshTokenTtlDays` value; using current config is unsafe.
- **Not based on:** revocation time. Revoked sessions retain their original `purgeAt`; revocation does not reset or accelerate `purgeAt`.
- **Active sessions:** must remain available until `expiresAt`. Authentication validity is `revoked === false` and `expiresAt > now`, never TTL deletion.

### 3.4 Safe Migration Ordering Before TTL Index Creation (Enforced and Corrected)

The provisioning entry point enforces this strict ordering before creating Session TTL index #7:

**Definitions:**

An existing `purgeAt` value is **invalid** when:
- It is **missing** (absent or null), or
- It is **not a valid BSON Date**, or
- It is **earlier than `expiresAt + 30 days`** (too-early).

**Migration procedure:**

1. **Inspect every existing Session document** before enabling or creating the TTL index.
2. **For records with valid `expiresAt`:** calculate `requiredMin = expiresAt + 30 days`. If `purgeAt` is invalid, backfill: `purgeAt = expiresAt + 30 days`. Do not leave valid-but-too-early dates unchanged.
3. **For records with missing/malformed `expiresAt`:** flag for operator review. **Remove/unset any existing `purgeAt`**. Preserve the Session document and all other fields. Do not invent `expiresAt`. Do not silently delete.
4. **Record every modified document** in an auditable migration report: `_id`, whether `purgeAt` was backfilled or unset, previous value, operator-review flag.
5. **Verify all of:**
   - **Condition 1:** Every Session with valid `expiresAt` has `purgeAt >= expiresAt + 30 days`.
   - **Condition 2:** Every Session with missing or malformed `expiresAt` has `purgeAt` unset. This includes operator-review records.
   - **Condition 3:** No Session has a `purgeAt` value earlier than its required retention date (`expiresAt + 30 days` for valid `expiresAt`) that would cause premature deletion before completing its full retention period. A Session with a valid `purgeAt` already in the past is allowed to be TTL-eligible if it has completed its full 30-day retention period (`purgeAt >= expiresAt + 30 days` at creation, and now > `purgeAt`). Legitimately expired records must not block TTL index creation. The verification must distinguish legitimate TTL eligibility (record completed retention) from premature deletion eligibility (record deleted before `expiresAt + 30 days`).
6. **TTL index creation only after Condition 1, Condition 2, AND Condition 3 all pass.** Conditions 1 and 2 alone are not sufficient.
7. **Operator-review records may remain unresolved** when TTL index is created, provided `purgeAt` is unset and Conditions 2–3 confirm they cannot be deleted by TTL. Preserved and reported for later manual investigation. They must **not** all be resolved before TTL creation.
8. **Only after all checks pass may the TTL index be created.**
9. **If verification fails, stop and do not create the TTL index.** Exit non-zero; require operator intervention.

**Ordering enforcement:** The script executes backfill-and-verify as a hard prerequisite gate. The TTL index creation call is behind a verification function returning false if any condition fails. If false, script throws and exits before index creation. Code-enforced, not a comment.

**TTL index already present:** Follow Case A or Case B (Section 2.5).

### 3.5 Missing, Invalid, or Malformed `expiresAt` Handling

- **Missing `expiresAt`:** Cannot compute `purgeAt`. Flag for operator review. Unset any existing `purgeAt`. Do not invent expiry. Do not silently delete.
- **Malformed `expiresAt` (non-date, null, invalid type):** Flag for operator review. Unset any existing `purgeAt`. Do not coerce or infer.
- **Operator-review records:** Excluded from backfill. `purgeAt` unset before TTL creation. Included in Conditions 2–3 verification. Excluded from Condition 1. May remain unresolved after TTL creation, protected from TTL deletion by no `purgeAt`. Operator resolves later via manual investigation.
- **No silent deletion:** TTL deletion applies only to records with valid `purgeAt` in the past. Missing/invalid `purgeAt` records are not deletion candidates until manually resolved.

### 3.6 TTL Deletion Timing

- TTL deletion on `{ purgeAt: 1 }` with `expireAfterSeconds: 0` is asynchronous, running on MongoDB's background TTL monitor (typically every 60 seconds).
- TTL deletion **must never** be relied upon for authentication validity. Authentication always checks `revoked` and `expiresAt` directly.
- TTL is cleanup/retention enforcement only.

### 3.7 Preserved Distinction

| Concept | Field | Checked By | Purpose |
|---|---|---|---|
| Session validity | `expiresAt` + `revoked` | Application logic on every auth request | Determine if session can still be used |
| Record retention | `purgeAt` | MongoDB TTL monitor (background) | Determine when document can be purged from storage |


---

## Section 4: Encryption Error Handling (Corrected)

### 4.1 Error Classification Policy

| Scenario | HTTP Status | Internal Code | Client Message | Log Details |
|---|---|---|---|---|
| Missing recovery record | 401 | `RECOVERY_NOT_FOUND` | "Session invalid" | Record `_id`, `sourceTokenHash` |
| Expired recovery record | 401 | `RECOVERY_EXPIRED` | "Session invalid" | Record `_id`, `expiresAt` |
| Invalid recovery record (malformed fields) | 401 | `RECOVERY_INVALID` | "Session invalid" | Record `_id`, validation failure |
| Unsupported `formatVersion` | 500 | `ENCRYPTION_UNSUPPORTED_VERSION` | "Internal server error" | Record `_id`, `formatVersion` |
| AES-GCM authentication-tag failure | 500 | `ENCRYPTION_AUTH_FAILURE` | "Internal server error" | Record `_id`, error type (no ciphertext) |
| Ciphertext corruption | 500 | `ENCRYPTION_DECRYPT_FAILURE` | "Internal server error" | Record `_id`, error type (no plaintext) |
| Missing or invalid encryption key | Startup failure | `CONFIG_INVALID_KEY` | N/A (process exits) | Key validation failure |
| Successful decryption | 200 | N/A | Success token | None (no crypto details logged) |

### 4.2 Missing, Expired, or Invalid Recovery Records: 401

- **Missing:** No document with the given `sourceTokenHash` exists. Return 401.
- **Expired:** Document exists but `expiresAt <= now`. Return 401.
- **Invalid:** Document exists but required fields are missing or malformed (e.g., `successorTokenEncrypted`, `iv`, `authTag` absent or wrong type). Return 401.
- These are **not** infrastructure failures; no retry is attempted.

### 4.3 Unsupported `formatVersion`: Fail Safely

- Read `formatVersion` from the recovery record.
- If `formatVersion` is a number greater than the current supported version (initially `1`), abort the transaction and return 500 with `ENCRYPTION_UNSUPPORTED_VERSION`.
- If `formatVersion` is a non-numeric type (string, object, null), abort the transaction and return 500 with `ENCRYPTION_UNSUPPORTED_VERSION`.
- Do **not** attempt an unknown decryption format. Do not fall back to a default version without explicit confirmation.
- Backward compatibility for existing records without `formatVersion` is preserved **only after** confirming that their actual stored encryption format matches version 1 (AES-256-GCM with the existing envelope structure). If the stored format cannot be confirmed as version 1, treat the record as unsupported (500).

### 4.4 AES-GCM Authentication-Tag Failure or Ciphertext Corruption

- If `decipher.final()` throws due to authentication-tag mismatch, abort the transaction immediately.
- Log an **internal security error** with the record `_id` and error type (no ciphertext, no plaintext, no key material).
- Return 500 with a generic message (`ENCRYPTION_AUTH_FAILURE` or `ENCRYPTION_DECRYPT_FAILURE`). Never expose cryptographic details to clients.
- Authentication-tag failure indicates data corruption or tampering; do not retry decryption.

### 4.5 Missing or Invalid Encryption Key: Startup Configuration Failure

- `RECOVERY_ENCRYPTION_KEY` must decode to exactly 32 bytes (256 bits) via `parse32ByteKey`.
- If the key is missing, not valid base64, or decodes to a length other than 32 bytes, the process fails at startup with `CONFIG_INVALID_KEY`.
- The API does not start without a valid encryption key.

### 4.6 No Cryptographic Details Exposed to Clients

- Client responses contain only generic error messages ("Session invalid", "Internal server error").
- Logs contain record identifiers and error types only — never ciphertext, plaintext, IV, auth tags, or the encryption key.
- Stack traces are not returned to clients.

---

## Section 5: Stage Boundaries (Clarified)

### 5.1 Stage 1 — Index Infrastructure and Provisioning Foundation

**Establishes:**
- Shared index specifications (`apps/api/src/database/migrations/index-definitions.ts`) covering all models (Section 2.4).
- Safe `autoIndex: false` configuration in `connection.ts`.
- Migration-state and lock infrastructure (`migration_state` and `migration_locks` collections, Section 0).
- Production provisioning entry point (`ensure-session-indexes.ts`, Section 2.5).

**Stage 1 does NOT:**
- Perform production backfill of `purgeAt` values.
- Create the Session TTL index (`idx_sessions_purgeAt_ttl_0`).
- Modify any refresh-token business logic.
- Modify `auth.controller.ts`, `refresh-token.service.ts`, or any authentication endpoint.

**TTL index creation prevention:** The TTL index creation call (`db.collection.createIndex({ purgeAt: 1 }, { expireAfterSeconds: 0 })`) is located exclusively in the Stage 2 code path of `ensure-session-indexes.ts`. Stage 1's provisioning script creates all non-TTL indexes (S1–S5, R1–R2, U1–SE4) and exits. No Stage 1 code path can reach the TTL index creation call.

### 5.2 Stage 2 — `purgeAt` Lifecycle, Backfill, Verification, and TTL Migration

**Implements:**
- `purgeAt` backfill for all existing Session documents (Section 3.4).
- Verification of Conditions 1–3 (Section 3.4).
- Operator-review handling (unset `purgeAt`, preserve for manual investigation).
- TTL index creation gate — creates `idx_sessions_purgeAt_ttl_0` only after all conditions pass.
- Migration-state checkpoint progression to `verification_complete` and `ttl_index_created`.

**Stage 2 does NOT:**
- Modify refresh-token recovery business logic.
- Change `recoverRefreshToken` or `rotateRefreshToken` transaction handling.
- Add integration tests.

### 5.3 Stage 3 — Refresh-Token Recovery, Idempotency, and Transaction Handling

**Implements:**
- Corrected idempotent recovery flow in `refresh-token.service.ts` (Section 1.2).
- Consistent no-match rule (Section 1.3).
- Safe unknown-commit handling (Section 1.4).
- `formatVersion` field on `RefreshTokenRecovery` (Section 4.3).
- Encryption error handling (Section 4).

**Stage 3 does NOT:**
- Create indexes or run migrations.
- Modify `purgeAt` assignment or backfill logic.

### 5.4 Stage 4 — Integration Tests and Regression Verification

**Implements:**
- Integration tests A1–F (Section 1.6).
- Complete regression verification (all existing 41 model tests + new integration tests).


## Section 4: Final Response Requirements

### 4.1 Explicit Confirmations

- **No source code was changed.** No `.ts`, `.js`, `.json`, or other source files were created, edited, or deleted.
- **No dependencies were installed.** No `pnpm install`, `npm install`, or similar commands were run.
- **No mutating commands were executed.** Read-only inspection commands may have been run.
- **No source files, dependencies, database records, or indexes were modified.**
- **Phase 1 and Phase 2 remain untouched.** All completed tasks in `TASKS.md` for Phase 1 and Phase 2 are unchanged.

### 4.2 Implementation Approval Required

This plan is complete and ready for review. No implementation has been performed. Separate implementation approval is required before:

1. Creating `apps/api/src/database/migrations/ensure-session-indexes.ts` with deterministic names, structural compatibility rules, backfill-before-TTL gating, operator-review record protection (unset `purgeAt`), TTL-already-present Case A / Case B detection, durable migration-state mechanism, and incompatible-index handling for Session (2–7) and RefreshTokenRecovery (R1–R2).
2. Updating `connection.ts` to set `autoIndex: false`.
3. Updating `refresh-token.service.ts` to implement the corrected idempotent recovery flow (conditional successor update with `lastUsedAt` on both normal and idempotent paths), consistent no-match rule, and safe unknown-commit handling.
4. Updating `auth.controller.ts` registration/login and `refresh-token.service.ts` rotation to assign `purgeAt = expiresAt + 30 days`, and creating a backfill/operator-review procedure for existing sessions missing or invalid `purgeAt`.
5. Updating test setup to invoke the same index definitions instead of relying solely on `Model.init()`.
6. Adding integration tests for Tests A1, A2, B, C, D, E, and F.

---

**End of Phase 3 Revised Execution Plan — Corrected (Final). Awaiting separate implementation approval.**
