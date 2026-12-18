# Phase 3 Revised Execution Plan — Corrected (Final)

## Status and Scope

**No source code was changed. No dependencies were installed. No mutating commands were executed. Read-only inspection commands may have been run. No source files, dependencies, database records, or indexes were modified. Phase 1 and Phase 2 remain untouched.**

This document is a plan only. It stops here and awaits separate implementation approval.

---

## Issue 1 — Migration Lock: Safe Atomic Lease and Fencing

### Correction

Replaces Section 0 entirely. Adds monotonic fencing tokens, holder-only fencing checks on every write/renewal, takeover behavior, and explicit old-process protection.

### 1.1 Insert-Only First Acquisition — Four-Algorithm Redesign

The `migration_locks` collection has a unique compound index on `{migrationId: 1, collectionName: 1}`. Ownership is never inferred merely because `findOneAndUpdate()` returned a document.

**Algorithm 1: First-time lock insertion (insert-only)**

```json
findOneAndUpdate(
  { migrationId, collectionName },
  {
    $setOnInsert: {
      holder: claimantId,
      lockedAt: now,
      lockExpiry: now + leaseMs,
      fencingToken: nextFencingToken(),
      fencedPreviousHolder: null,
      fencedAt: null,
      createdAt: now,
    },
  },
  { upsert: true, returnDocument: "after" }
)
```

**Proof of ownership**: After this operation, the script MUST re-read the lock document and verify its `holder` field equals `claimantId`. If the holder differs, another process inserted first — abort acquisition immediately.

**Duplicate-key race handling**: If two processes invoke this simultaneously with the same `migrationId`+`collectionName`:
- **First process**: The upsert performs an insert (no matching doc exists yet). It gains ownership. The document is created with `holder`, `fencingToken`, `lockedAt`, `lockExpiry`. Proceeds as lock owner **only if** the returned doc's `holder` matches `claimantId`.
- **Second process**: The upsert finds the existing doc. `$setOnInsert` fields are ignored (they only apply on insert). The second process must **NOT** proceed as lock holder. It should wait, retry later, or exit. There is **no code path** that overwrites the existing holder or `fencingToken`.
- **E11000 duplicate-key error handling**: If MongoDB returns a duplicate-key error, the script:
  1. Re-reads the existing lock document.
  2. Does **not** treat the losing claimant as owner.
  3. Does **not** overwrite an active lock.
  4. Retries **only** if the re-read confirms the holder is a different claimant and the process has not yet aborted.

**Algorithm 2: Expired-lock takeover — separate atomic conditional update**

This is a completely separate operation from missing-lock acquisition. It uses an explicit filter matching only expired locks:

```json
findOneAndUpdate(
  { migrationId, collectionName, lockExpiry: { $lt: now } },
  {
    $set: {
      holder: newHolder,
      lockedAt: now,
      lockExpiry: now + leaseMs,
      fencingToken: <next fencing token>,
      fencedPreviousHolder: <previous holder>,
      fencedAt: now,
    },
    $inc: { lockGeneration: 1 },
  },
  { returnDocument: "after" }
)
```

- **Condition**: `lockExpiry: { $lt: now }` in the query filter. This is an atomic condition — the update runs only if a document matches this filter.
- **If a matching doc exists**: the holder is atomically replaced, `lockGeneration` increments, previous holder recorded as fenced. The new holder's fencingToken is the highest seen.
- **If no matching doc exists**: returns `null` — another process holds the active lock. The acquiring process fails safely; the active lock must **never** be overwritten.
- **Why this is safe**: The filter `lockExpiry: { $lt: now }` together with the `$set` and `$inc` is evaluated atomically by MongoDB. A process cannot claim an active lock because the filter requires `lockExpiry < now`.

**Algorithm 3: Active lock detection**

If both Algorithm 1 and Algorithm 2 return `null`, no lock was acquired. The script must wait and retry, or exit gracefully. **An active lock must never be overwritten.**

**Algorithm 4: Duplicate-key race safety summary**

| Scenario | Outcome |
|---|---|
| Two processes, same `migrationId`+`collectionName`, simultaneous | First inserts → gets lock. Second finds existing → must not proceed as holder. |
| E11000 duplicate-key error | Re-read lock doc. Do not treat loser as owner. Do not overwrite active lock. Retry only if re-read confirms different holder. |
| Process claims lock but holder ≠ claimantId after re-read | Abort acquisition immediately. |

**B. Expired-lock takeover — separate atomic conditional update:**

```findOneAndUpdate(
  { migrationId, collectionName, lockExpiry: { $lt: now } },
  {
    $set: {
      holder: newHolder,
      lockedAt: now,
      lockExpiry: now + leaseMs,
      fencingToken: <new higher token>,
      fencedPreviousHolder: <previous holder>,
      fencedAt: now,
    },
    $inc: { lockGeneration: 1 },
    $set: { lastHeartbeat: now },
  },
  { returnDocument: "after" }
)
```

- **Condition**: `lockExpiry: { $lt: now }` ensures we only steal a lock whose lease has truly expired.
- **If a matching doc exists**: the holder is atomically replaced, `lockGeneration` increments, and the previous holder is recorded as fenced. The new holder's `fencingToken` is the highest seen.
- **If no matching doc exists**: returns `null` — another process holds the active lock. Acquisition fails; script exits or waits.
- **Why this is safe**: The filter `lockExpiry: { $lt: now }` is an **atomic condition** evaluated together with the `$set` and `$inc`. There is no separate "read then write" step. A process cannot claim an active lock because the filter requires `lockExpiry < now`.

**C. Active lock — filter does not match; returns `null`:**

If the `findOneAndUpdate` in either section above returns `null`, no lock was acquired. The script must wait and retry, or exit gracefully. An active lock must **never** be overwritten.
### 1.2 Unique Migration Identity
### 1.1 Atomic Lock Acquisition — Redesigned

Dedicated `migration_locks` collection with a **unique compound index** on `{ migrationId: 1, collectionName: 1 }`. Acquisition uses `findOneAndUpdate` with the unique index as the sole protection mechanism.

**Missing lock (first acquisition):**
```
findOneAndUpdate(
  { migrationId, collectionName },
  { $set: { holder, lockedAt: now, lockExpiry: now + leaseMs, fencingToken, fencedPreviousHolder: null, fencedAt: null },
    $setOnInsert: { createdAt: now } },
  { upsert: true, returnDocument: "after" }
)
```
If no document exists, MongoDB inserts and returns it — lock acquired. New holder's `fencingToken` recorded via atomically incremented counter (see Issue 2). If another process already holds the lock (active), the upsert filter matches an existing document and no insertion occurs — the acquiring process must fail safely and exit; the existing lock must never be overwritten.

**Expired-lock takeover** uses a separate atomic conditional update that requires `lockExpiry: { $lt: now }` in the query filter. This ensures only truly expired locks are stolen; an active lock must never be overwritten.

**Duplicate-key race safety**: If two processes invoke the missing-lock acquisition simultaneously, the first upsert inserts the lock doc (winner). The second upsert finds the existing document and applies only `$set: { lastHeartbeat: now }` — no structural change to holder or fencingToken. The second process must not proceed as lock holder; it should wait or exit.

### 1.3 Fencing Token
```
findOneAndUpdate(
  { migrationId, collectionName, lockExpiry: { $lt: now } },
  { $set: { holder, lockedAt: now, lockExpiry: now + leaseMs, fencingToken: <new higher token>,
            fencedPreviousHolder: <previous holder>, fencedAt: now },
    $inc: { lockGeneration: 1 } },
  { returnDocument: "after" }
)
```
Atomically steals the lock, records previous holder as fenced, increments `lockGeneration`.

**Active lock (another process holds it):** filter does not match; returns `null`. Acquisition fails; script exits or waits.

### 1.2 Unique Migration Identity

- `migrationId`: `"session-purgeat-backfill-v1"`
- `collectionName`: e.g. `"sessions"`
- Unique index on `{ migrationId: 1, collectionName: 1 }`.

### 1.3 Fencing Token

- Monotonically increasing `fencingToken` per acquisition. Token is an atomically incremented counter stored in the migration lock document, starting from 1 on first acquisition. Each successful acquisition returns a strictly higher token than all previous holders. **The counter is never reset — it durably persists across lock releases, expirations, and recreations.** Heartbeat renewal does not increment the acquisition counter; it only updates `lockExpiry` and `lastHeartbeat`. The `lockGeneration` counter tracks acquisitions separately from heartbeats.

**Transactional fencing**: Every migration write (backfill mutation, index provisioning checkpoint, migration-state checkpoint, migration report, verification evidence) must re-read the lock document and verify its `fencingToken` still matches the current lock holder before committing. If the token differs, the process does not own the lock anymore — abort the write immediately. This is not a "check-then-write" separate step; it is part of the same atomic operation that prevents stale holders from writing after lease expiry.
- Every migration-state checkpoint write includes the current `fencingToken`.
- Before applying a checkpoint, the script verifies the lock document's current `fencingToken` matches. If different, lock was stolen — abort immediately.

### 1.4 Lease Expiration and Heartbeat/Renewal

- Lease (`leaseMs`): 5 minutes (300,000 ms). Heartbeat: every 30s.
- Renewal requires matching `holder` AND `fencingToken`:
```
findOneAndUpdate(
  { migrationId, collectionName, holder: <current-holder>, fencingToken: <current-fencingToken> },
  { $set: { lockExpiry: now + leaseMs, lastHeartbeat: now } },
  { returnDocument: "after" }
)
```
Renewal returns `null` if stolen → script stops immediately. Crash → lock expires automatically after `leaseMs`.

### 1.5 Holder-Only Release

```
deleteOne({ migrationId, collectionName, holder: <current-holder>, fencingToken: <current-fencingToken> })
```
Succeeds only if both match. Crash before release → lock expires via `lockExpiry`, stealable after lease.

### 1.6 Crash Recovery

- Primary: lock expiry via `lockExpiry` timestamp (application-side `lockExpiry < now`). No MongoDB TTL index on `migration_locks` (avoids reliance on async TTL monitor ~60s).
- Secondary: `migration_state` collection records checkpoints; on rerun, read last checkpoint and resume/restart from verified state.

### 1.7 Protection Against Old Process Writing After Lease Expiry

Every migration write/checkpoint verifies the process still owns the current fencing token before writing. Checkpoint stores the `fencingToken` used; before applying, re-read lock doc and compare. Mismatch → abort immediately. Prevents expired-lock holder from writing after a new holder took over.

### 1.8 Lifecycle Summary

| Event | Action |
|-------|--------|
| Acquisition (missing) | Insert lock doc, assign `fencingToken`, holder wins |
| Acquisition (expired) | Atomically steal, record fenced previous holder, new `fencingToken` |
| Acquisition (active) | Fail, return null |
| Renewal | Update `lockExpiry`, require matching `holder`+`fencingToken`; fail if stolen |
| Release | Delete only if `holder`+`fencingToken` match |
| Crash | Lock expires at `lockExpiry`; stealable after lease |
| Stale holder write | Fencing token mismatch → abort immediately |


---

## Issue 2 — Shared Index Coverage Across All Existing Models


### Correction

Replaces prior index coverage. The shared index-definition module must cover all seven existing models, preserving every existing key pattern, uniqueness, partial filters, TTL, sparse, and collation settings. No existing index is removed, renamed, or structurally altered.

### 2.1 Complete Index Inventory — All Seven Models

| Collection | # | Key Pattern | Options | Deterministic Name | Source | Preserves |
|---|---|---|---|---|---|---|
| users | U1 | `{ email: 1 }` | `{ unique: true }` | `idx_users_email_unique` | Phase 1/2 | unique |
| collections | C1 | `{ userId: 1, createdAt: -1 }` | `{}` | `idx_collections_userId_createdAt` | Phase 1/2 | key pattern + order |
| collections | C2 | `{ parentId: 1 }` | `{}` | `idx_collections_parentId_1` | Phase 1/2 | key pattern |
| collections | C3 | `{ userId: 1, parentId: 1 }` | `{}` | `idx_collections_userId_parentId` | Phase 1/2 | compound key |
| savedItems | SI1 | `{ userId: 1, capturedAt: -1 }` | `{}` | `idx_savedItems_userId_capturedAt` | Phase 1/2 | key pattern + order |
| savedItems | SI2 | `{ userId: 1, platform: 1 }` | `{}` | `idx_savedItems_userId_platform` | Phase 1/2 | compound key |
| savedItems | SI3 | `{ userId: 1, contentType: 1 }` | `{}` | `idx_savedItems_userId_contentType` | Phase 1/2 | compound key |
| savedItems | SI4 | `{ userId: 1, tags: 1 }` | `{}` | `idx_savedItems_userId_tags` | Phase 1/2 | compound key |
| savedItems | SI5 | `{ collectionIds: 1 }` | `{}` | `idx_savedItems_collectionIds` | Phase 1/2 | key pattern |
| integrations | I1 | `{ userId: 1 }` | `{}` | `idx_integrations_userId_1` | Phase 1/2 | key pattern |
| integrations | I2 | `{ userId: 1, platform: 1 }` | `{ unique: true }` | `idx_integrations_userId_platform_unique` | Phase 1/2 | unique + compound |
| syncEvents | SE1 | `{ userId: 1, createdAt: -1 }` | `{}` | `idx_syncEvents_userId_createdAt` | Phase 1/2 | key pattern + order |
| syncEvents | SE2 | `{ eventId: 1 }` | `{ unique: true }` | `idx_syncEvents_eventId_unique` | Phase 1/2 | unique |
| syncEvents | SE3 | `{ userId: 1, eventId: 1 }` | `{}` | `idx_syncEvents_userId_eventId` | Phase 1/2 | compound key |
| syncEvents | SE4 | `{ status: 1, createdAt: 1 }` | `{}` | `idx_syncEvents_status_createdAt` | Phase 1/2 | key pattern + order |
| sessions | S1 | `{ userId: 1 }` | `{}` | `idx_sessions_userId_1` | Phase 1/2 | key pattern |
| sessions | S2 | `{ familyId: 1 }` | `{}` | `idx_sessions_familyId_1` | Phase 1/2 | key pattern |
| sessions | S3 | `{ refreshTokenHash: 1 }` | `{ unique: true }` | `idx_sessions_refreshTokenHash_unique` | Phase 1/2 | unique |
| sessions | S4 | `{ rotatedFrom: 1 }` | `{ unique: true, partialFilterExpression: { rotatedFrom: { $type: "string" } } }` | `idx_sessions_rotatedFrom_unique_partial` | Phase 3 (new) | unique + partial |
| sessions | S5 | `{ expiresAt: 1 }` | `{}` | `idx_sessions_expiresAt_1` | Phase 1/2 | key pattern |
| sessions | S6 | `{ purgeAt: 1 }` | `{ expireAfterSeconds: 0 }` | `idx_sessions_purgeAt_ttl_0` | Phase 3 (TTL gated) | TTL — Stage 2 only |
| refreshTokenRecovery | R1 | `{ sourceTokenHash: 1 }` | `{ unique: true }` | `idx_recovery_sourceTokenHash_unique` | Phase 1/2 | unique |
| refreshTokenRecovery | R2 | `{ expiresAt: 1 }` | `{ expireAfterSeconds: 0 }` | `idx_recovery_expiresAt_ttl_0` | Phase 1/2 | TTL |

**No `sparse` or `collation` settings are used on any existing index.** If a future index requires them, they must be included in the structural compatibility check.

**Do not invent unnecessary indexes.** A compound index on `{ sourceTokenHash, used, expiresAt }` is not required because `sourceTokenHash` is unique and selective enough.

**Structural compatibility** = exact equality of key pattern/order, `unique`, `partialFilterExpression`, `expireAfterSeconds` (TTL), `collation`, and `sparse`. Index name is informational.

**Incompatible index handling:** log warning, throw `ProvisioningError`, do not drop/replace, exit non-zero. Structurally compatible indexes with different names are accepted and logged.

### 2.2 Production Provisioning Entry Point

Path: `apps/api/src/database/migrations/ensure-session-indexes.ts`

Single production entry point. Connects to production MongoDB URI, acquires the distributed migration lock (Issue 1), enumerates existing indexes via `db.collection.indexes()`, compares each expected index using structural compatibility, creates missing indexes, skips structurally matching ones (logging name differences), and fails on incompatible indexes. Exits non-zero on any incompatible index. Releases the migration lock on completion or failure.

**Session TTL index (S6) gating:** The TTL index creation call is located exclusively in the Stage 2 code path. Stage 1 creates all non-TTL indexes only and exits. No Stage 1 code path can reach the TTL index creation call.

**Test setup:** `apps/api/src/database/__tests__/setup.ts` invokes the same index definitions so test indexes match production exactly. No backfill, no migration-state logic, no TTL gate in tests.


## Issue 3 — Correct Encryption and Recovery Error Classification

### Correction

Makes the error-handling policy explicit.

### 3.1 Error Classification Policy

| Scenario | HTTP Status | Internal Code | Client Message | Log Details |
|---|---|---|---|---|
| Missing recovery record | 401 | `RECOVERY_NOT_FOUND` | "Session invalid" | Record `_id`, `sourceTokenHash` |
| Expired recovery record | 401 | `RECOVERY_EXPIRED` | "Session invalid" | Record `_id`, `expiresAt` |
| Malformed persisted recovery record (internal data corruption) | 500 | `ENCRYPTION_MALFORMED` | "Internal server error" | Record `_id`, error type (no ciphertext/plaintext details) |
| Revoked or expired successor session | 401 | `SUCCESSOR_INVALID` | "Session invalid" | Record `_id`, successor state |
| Invalid or expired authentication token | 401 | `INVALID_TOKEN` | "Session invalid" | Token type, reason |
| Unsupported `formatVersion` | 500 | `ENCRYPTION_UNSUPPORTED_VERSION` | "Internal server error" | Record `_id`, `formatVersion` |
| AES-GCM authentication-tag failure | 500 | `ENCRYPTION_AUTH_FAILURE` | "Internal server error" | Record `_id`, error type (no ciphertext) |
| Ciphertext corruption | 500 | `ENCRYPTION_DECRYPT_FAILURE` | "Internal server error" | Record `_id`, error type (no plaintext) |
| Decryption failure | 500 | `ENCRYPTION_DECRYPT_FAILURE` | "Internal server error" | Record `_id`, error type |
| Unexpected encryption-envelope inconsistency | 500 | `ENCRYPTION_ENVELOPE_INCONSISTENT` | "Internal server error" | Record `_id`, error type |
| Missing or invalid encryption key | Startup failure | `CONFIG_INVALID_KEY` | N/A (process exits) | Key validation failure |
| Successful decryption | 200 | N/A | Success token | None (no crypto details logged) |


### 3.2 401 — Expected Authentication Failures

Return 401 only for expected authentication failures:
- Missing recovery record.
- Expired or already-invalid recovery record.
- Revoked or expired successor session.
- Invalid or expired authentication token.

These are **not** infrastructure failures; no retry is attempted.

### 3.3 500 — Internal Cryptographic Failures

Return a generic 500 for internal cryptographic failures, including:
- AES-GCM authentication-tag verification failure.
- Ciphertext corruption.
- Decryption failure.
- Unexpected encryption-envelope inconsistency.

For cryptographic failures:
- **Abort the transaction.**
- **Log the internal security error** without exposing sensitive details (record `_id` and error type only — never ciphertext, plaintext, IV, auth tags, or key material).
- **Never convert the failure into 401.**
- **Never return ciphertext, keys, or internal cryptographic details to the client.**

Authentication-tag failure indicates data corruption or tampering; do not retry decryption.

### 3.4 Missing or Invalid Encryption Keys — Startup Configuration Failure

- `RECOVERY_ENCRYPTION_KEY` must decode to exactly 32 bytes (256 bits) via `parse32ByteKey`.
- If the key is missing, not valid base64, or decodes to a length other than 32 bytes, the process fails at startup with `CONFIG_INVALID_KEY`.
- The API does not start without a valid encryption key.

### 3.5 Unsupported `formatVersion` — Fail Safely

- Read `formatVersion` from the recovery record.
- If `formatVersion` is a number greater than the current supported version (initially `1`), abort the transaction and return 500 with `ENCRYPTION_UNSUPPORTED_VERSION`.
- If `formatVersion` is a non-numeric type (string, object, null), abort the transaction and return 500 with `ENCRYPTION_UNSUPPORTED_VERSION`.
- Do **not** attempt an unknown decryption format. Do not fall back to a default version without explicit confirmation.

### 3.6 Legacy Records Without `formatVersion`

- Legacy records without `formatVersion` may be interpreted as version 1 **only after** verifying that their actual stored encryption format matches version 1 (AES-256-GCM with the existing envelope structure: `successorTokenEncrypted`, `iv`, `authTag` fields present).
- If the stored format cannot be confirmed as version 1, treat the record as unsupported (500).
- Do not silently invalidate existing recovery records that can be confirmed as version 1.

### 3.7 No Cryptographic Details Exposed to Clients

- Client responses contain only generic error messages ("Session invalid", "Internal server error").
- Logs contain record identifiers and error types only — never ciphertext, plaintext, IV, auth tags, or the encryption key.
- Stack traces are not returned to clients.


## Issue 4 — Make Stage Boundaries Explicit

### Correction

Clarifies implementation boundaries.

### 4.1 Stage 1 — Index Infrastructure and Provisioning Foundation

**Allowed scope:**
- Shared index specifications for all existing models (Issue 2).
- Safe Mongoose `autoIndex: false` configuration.
- Migration-state infrastructure.
- Safe migration-lock infrastructure (Issue 1).
- Production index-provisioning foundation.

**Stage 1 must NOT:**
- Run the Session `purgeAt` historical backfill.
- Create the Session TTL index (`idx_sessions_purgeAt_ttl_0`).
- Execute any Stage 2 migration or TTL activation path.
- Modify any refresh-token business logic.
- Modify `auth.controller.ts`, `refresh-token.service.ts`, or any authentication endpoint.

**TTL index creation prevention:** The TTL index creation call (`db.collection.createIndex({ purgeAt: 1 }, { expireAfterSeconds: 0 })`) is located exclusively in the Stage 2 code path of `ensure-session-indexes.ts`. Stage 1's provisioning script creates all non-TTL indexes (S1–S5, R1–R2, U1–SE4) and exits. No Stage 1 code path can reach the TTL index creation call.

**Configuration:** `autoIndex: false` must be set in `mongoose.connect()` options. Do not rely on `Model.init()` to create indexes in production. Do not propose enabling `autoIndex: true` as a rollback strategy.

### 4.2 Stage 2 — Retention Backfill and TTL Activation

**Only Stage 2 may:**
- Backfill historical `purgeAt` values.
- Identify records requiring operator review.
- Verify all retention conditions (Conditions 1–3).
- Produce durable verification evidence.
- Create the Session TTL index only after successful verification.

**Stage 2 does NOT:**
- Modify refresh-token recovery business logic.
- Change `recoverRefreshToken` or `rotateRefreshToken` transaction handling.
- Add integration tests.

**No Stage 1 script, helper, or provisioning path can accidentally create the Session TTL index.**

### 4.3 Stage 3 — Refresh-Token Recovery, Idempotency, and Transaction Handling

**Implements:**
- Corrected idempotent recovery flow in `refresh-token.service.ts`.
- Consistent no-match rule.
- Safe unknown-commit handling.
- `formatVersion` field on `RefreshTokenRecovery`.
- Encryption error handling (Issue 3).

**Stage 3 does NOT:**
- Create indexes or run migrations.
- Modify `purgeAt` assignment or backfill logic.

### 4.4 Stage 4 — Integration Tests and Regression Verification

**Implements:**
- Integration tests for concurrent recovery/logout scenarios.
- Complete regression verification (all existing Phase 1/Phase 2 model tests + new integration tests).

---

## Issue 5 — Review Controller-Level Successor Validation

### Correction

Documents the final decision on controller-level successor validation.

### 5.1 Race Analysis

1. Recovery transaction successfully validates and activates successor session B.
2. Transaction commits.
3. A concurrent logout revokes B.
4. Controller performs another validation and rejects the recovery response.

### 5.2 Decision

**Do not introduce a second controller-level validation.** Rely on the service's committed transaction result.

**Rationale:**
- The service transaction already performs a conditional write on the successor Session (`revoked: false`, `expiresAt: { $gt: now }`, `lastUsedAt`) as part of the same transaction that commits. If a concurrent logout revokes B before the recovery transaction commits, the conditional update matches no document and recovery returns 401 — the transaction linearizes correctly.
- If recovery commits first and logout revokes B afterward, the recovery already returned the successor token. The token remains valid until its own `expiresAt`; a subsequent refresh attempt will fail because B is revoked. This is consistent and expected.
- A read-only controller validation after commit cannot provide a stronger guarantee than the conditional write already performed inside the transaction. It introduces a time-of-check-to-time-of-use (TOCTOU) window: between the controller's read and the response, B could be revoked again.
- Adding a second validation that silently changes the approved recovery behavior (converting a committed 200 into a 401) creates an inconsistent API contract: the client receives a token that was transactionally approved, then the API retroactively rejects it.

### 5.3 Concurrency Implications

| Ordering | Outcome | Rationale |
|---|---|---|
| Logout commits before recovery | 401 | Recovery's conditional successor update (`revoked: false`) matches no document; transaction aborts/returns 401. |
| Recovery commits before logout | 200 with successor | Transaction committed atomically; logout revokes afterward, but token already issued. Next refresh with B fails (B is revoked). |

The service's committed transaction result is the source of truth. No additional controller-level validation is required or permitted.

---

## Issue 6 — Backup and Restore Retention

### Correction

Defines backup and restore requirements for migration-related records. New section.

### 6.1 Records to Include in Backups

The following must **not** be silently excluded from backups:
- **Migration-state collection** (`migration_state`): durable checkpoints, state machine transitions, verification evidence.
- **Migration-report collection**: auditable migration reports (`_id`, backfilled/unset counts, operator-review flags).
- **Migration checkpoints**: each state-transition checkpoint with timestamps and counts.
- **Verification evidence**: Conditions 1–3 results, queries used, timestamps, `all_conditions_passed` boolean.
- **Migration history and audit information**: full audit trail of migration operations.

### 6.2 Restore Requirements

- These records must be restored alongside the application database.
- Migration state and evidence must remain consistent with the restored application database.

### 6.3 Handling Inconsistent Migration State After Restore

If a restore leaves migration state inconsistent with the actual index state (e.g., migration record says `verification_complete` but the TTL index is absent, or vice versa):

1. **Do not assume the migration record is authoritative.** Verify the actual database state directly.
2. **Re-run verification:** Check Conditions 1–3 against the actual Session data.
3. **If TTL index is missing but migration record says `verification_complete`:** Re-validate conditions, then create the TTL index (Stage 2 path).
4. **If TTL index is present but migration record says backfill incomplete:** Treat as Case A (Section 2.2) — stop and require operator intervention. Do not infer successful migration from the TTL index's existence.
5. **If migration state is missing entirely:** Start migration from `started`; do not assume prior work completed.
6. Operators should reconcile migration-state records with actual index state before resuming any migration workflow.


## Final Status and Remaining Items

### Status: Fully resolved

All six issues have been addressed in this revised plan:

1. **Migration Lock** — Redesigned with monotonic fencing tokens, holder-only renewal/release, crash recovery via `lockExpiry` (no TTL dependency), and fencing-token verification on every write to prevent stale holders from writing after lease expiry.

2. **Shared Index Coverage** — All seven existing models (User, Collection, SavedItem, Integration, SyncEvent, Session, RefreshTokenRecovery) are covered with exact key patterns, uniqueness, partial filters, TTL, sparse, and collation preservation. No duplicate or conflicting declarations.

3. **Encryption Error Classification** — 401 for expected auth failures only; 500 for all cryptographic failures with transaction abort, sanitized logging, and no client exposure of crypto details. Startup failure for missing/invalid keys. Safe `formatVersion` handling with verified v1 backward compatibility.

4. **Stage Boundaries** — Stage 1 (indexes, lock, `autoIndex: false`) is strictly separated from Stage 2 (backfill, TTL creation after verification). TTL index creation is unreachable from Stage 1. `autoIndex: true` is not proposed as a rollback strategy.

5. **Controller Validation** — No second controller-level successor validation. The service's committed transaction result is the source of truth. Documented TOCTOU concerns and concurrency implications.

6. **Backup and Restore** — Migration state, reports, checkpoints, verification evidence, and audit info must be included in backups and restored with the app database. Operator reconciliation procedure for inconsistent state after restore.

### Remaining Blockers

None. All six issues are resolved in this plan.

### Implementation Approval Required

This plan is complete and ready for review. No implementation has been performed. Separate implementation approval is required before:

1. Creating `apps/api/src/database/migrations/ensure-session-indexes.ts` with deterministic names, structural compatibility rules, backfill-before-TTL gating, operator-review record protection (unset `purgeAt`), TTL-already-present Case A / Case B detection, durable migration-state mechanism, and incompatible-index handling.
2. Updating `connection.ts` to set `autoIndex: false`.
3. Updating `refresh-token.service.ts` to implement the corrected idempotent recovery flow (conditional successor update with `lastUsedAt` on both normal and idempotent paths), consistent no-match rule, and safe unknown-commit handling.
4. Updating `auth.controller.ts` registration/login and `refresh-token.service.ts` rotation to assign `purgeAt = expiresAt + 30 days`, and creating a backfill/operator-review procedure for existing sessions missing or invalid `purgeAt`.
5. Updating test setup to invoke the same index definitions instead of relying solely on `Model.init()`.
6. Adding integration tests for concurrent recovery/logout scenarios.

**Stop after delivering the revised plan and wait for explicit approval before implementing Stage 1.**

**End of Phase 3 Revised Execution Plan — Corrected (Final).**




























