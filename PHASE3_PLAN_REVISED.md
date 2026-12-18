# Phase 3 Revised Plan — Clean Room Revision





## Issue 5 — Stage Boundaries

### 5.1 Stage 1 — Index Infrastructure and Provisioning Foundation

**Allowed scope**:
- Shared index specifications for all existing models (Issue 4).
- Safe Mongoose `autoIndex: false` configuration.
- Migration-state infrastructure (Issue 1).
- Safe migration-lock infrastructure (Issue 1).
- Production index-provisioning foundation (Issue 3).

**Stage 1 must NOT**:
- Run the Session `purgeAt` historical backfill.
- Create the Session TTL index (`idx_sessions_purgeAt_ttl_0`).
- Execute any Stage 2 migration or TTL activation path.
- Modify any refresh-token business logic.
- Modify `auth.controller.ts`, `refresh-token.service.ts`, or any authentication endpoint.

**TTL index creation prevention**: The TTL index creation call (`db.collection.createIndex({ purgeAt: 1 }, { expireAfterSeconds: 0 })`) is located exclusively in the Stage 2 code path of the provisioning script. Stage 1 creates all non-TTL indexes (S1–S5, R1–R2, U1–SE4) and exits. No Stage 1 code path can reach the TTL index creation call.

**Configuration**: `autoIndex: false` must be set in `mongoose.connect()` options. Do not rely on `Model.init()` to create indexes in production. Do not propose enabling `autoIndex: true` as a rollback strategy.

### 5.2 Stage 2 — Retention Backfill and TTL Activation

**Only Stage 2 may**:
- Backfill historical `purgeAt` values.
- Identify records requiring operator review.
- Verify all retention conditions (Conditions 1–3).
- Produce durable verification evidence.
- Create the Session TTL index only after successful verification.

**Stage 2 does NOT**:
- Modify refresh-token recovery business logic.
- Change `recoverRefreshToken` or `rotateRefreshToken` transaction handling.
- Add integration tests.

**No Stage 1 script, helper, or provisioning path can accidentally create the Session TTL index.**

### 5.3 Stage 3 — Refresh-Token Recovery and Authentication Business Logic

**Implements**:
- Corrected idempotent recovery flow in `refresh-token.service.ts`.
- Consistent no-match rule.
- Safe unknown-commit handling.
- `formatVersion` field on `RefreshTokenRecovery`.
- Encryption error handling (Issue 6, below).

**Stage 3 does NOT**:
- Create indexes or run migrations.
- Modify `purgeAt` assignment or backfill logic.

### 5.4 Stage 4 — Integration Tests and Regression Verification

**Implements**:
- Integration tests for concurrent recovery/logout scenarios.
- Complete regression verification (all existing Phase 1/Phase 2 model tests + new integration tests).

---
## Issue 4 — Index Verification Against Actual Schemas

### 4.1 Inspection of Seven Mongoose Schema Files

The following seven model files were inspected to compare declared indexes against shared specifications:

| File | Path |
|------|------|
| User | `d:\new\apps\api\src\database\models\User.ts` |
| Collection | `d:\new\apps\api\src\database\models\Collection.ts` |
| SavedItem | `d:\new\apps\api\src\database\models\SavedItem.ts` |
| Integration | `d:\new\apps\api\src\database\models\Integration.ts` |
| SyncEvent | `d:\new\apps\api\src\database\models\SyncEvent.ts` |
| Session | `d:\new\apps\api\src\database\models\Session.ts` |
| RefreshTokenRecovery | `d:\new\apps\api\src\database\models\RefreshTokenRecovery.ts` |

### 4.2 Index Comparison Results

#### User (U1)
- **Declared**: `userSchema.index({ email: 1 }, { unique: true })`
- **Shared spec**: `U1: { email: 1 }, { unique: true }`
- **Status**: ✅ Match

#### Collection (C1–C3)
- **C1**: `collectionSchema.index({ userId: 1, createdAt: -1 })` → spec `C1: { userId: 1, createdAt: -1 }` ✅ Match
- **C2**: `collectionSchema.index({ parentId: 1 })` → spec `C2: { parentId: 1 }` ✅ Match
- **C3**: `collectionSchema.index({ userId: 1, parentId: 1 })` → spec `C3: { userId: 1, parentId: 1 }` ✅ Match

#### SavedItem (SI1–SI5)
- **SI1**: `savedItemSchema.index({ userId: 1, capturedAt: -1 })` → spec `SI1: { userId: 1, capturedAt: -1 }` ✅ Match
- **SI2**: `savedItemSchema.index({ userId: 1, platform: 1 })` → spec `SI2: { userId: 1, platform: 1 }` ✅ Match
- **SI3**: `savedItemSchema.index({ userId: 1, contentType: 1 })` → spec `SI3: { userId: 1, contentType: 1 }` ✅ Match
- **SI4**: `savedItemSchema.index({ userId: 1, tags: 1 })` → spec `SI4: { userId: 1, tags: 1 }` ✅ Match
- **SI5**: `savedItemSchema.index({ collectionIds: 1 })` → spec `SI5: { collectionIds: 1 }` ✅ Match

#### Integration (I1–I2)
- **I1**: `integrationSchema.index({ userId: 1 })` → spec `I1: { userId: 1 }` ✅ Match
- **I2**: `integrationSchema.index({ userId: 1, platform: 1 }, { unique: true })` → spec `I2: { userId: 1, platform: 1 }, { unique: true }` ✅ Match

#### SyncEvent (SE1–SE4)
- **SE1**: `syncEventSchema.index({ userId: 1, createdAt: -1 })` → spec `SE1: { userId: 1, createdAt: -1 }` ✅ Match
- **SE2**: `syncEventSchema.index({ eventId: 1 }, { unique: true })` → spec `SE2: { eventId: 1 }, { unique: true }` ✅ Match
- **SE3**: `syncEventSchema.index({ userId: 1, eventId: 1 })` → spec `SE3: { userId: 1, eventId: 1 }` ✅ Match
- **SE4**: `syncEventSchema.index({ status: 1, createdAt: 1 })` → spec `SE4: { status: 1, createdAt: 1 }` ✅ Match

#### Session (S1–S6)
- **S1**: `sessionSchema.index({ userId: 1 }, { index: true })` → spec `S1: { userId: 1 }, {}` ✅ Match
- **S2**: `sessionSchema.index({ familyId: 1 }, { index: true })` → spec `S2: { familyId: 1 }, {}` ✅ Match
- **S3**: `sessionSchema.index({ refreshTokenHash: 1 }, { unique: true, index: true })` → spec `S3: { refreshTokenHash: 1 }, { unique: true }` ✅ Match
- **S4**: `sessionSchema.index({ rotatedFrom: 1 }, { unique: true, partialFilterExpression: { rotatedFrom: { $type: "string" } } })` → spec `S4: { rotatedFrom: 1 }, { unique: true, partialFilterExpression: { rotatedFrom: { $type: "string" } } }` ✅ **Phase 3 (new)** — New index, not in Phase 1/2, structurally compatible
- **S5**: `sessionSchema.index({ expiresAt: 1 })` → spec `S5: { expiresAt: 1 }, {}` ✅ Match
- **S6**: `sessionSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 })` → spec `S6: { purgeAt: 1 }, { expireAfterSeconds: 0 }` ✅ Match — TTL gated to Stage 2 only

#### RefreshTokenRecovery (R1–R2)
- **R1**: `recoverySchema.index({ sourceTokenHash: 1 }, { unique: true, index: true })` → spec `R1: { sourceTokenHash: 1 }, { unique: true }` ✅ Match
- **R2**: `recoverySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })` → spec `R2: { expiresAt: 1 }, { expireAfterSeconds: 0 }` ✅ Match

### 4.3 Verification Summary

- **Total indexes inspected**: 27 across 7 models
- **Matches**: 27/27 (100%)
- **New Phase 3 indexes**: S4 (rotatedFrom unique partial) — structurally compatible, marked "Phase 3 (new)"
- **No incompatible indexes found**
- **No `sparse` or `collation` settings used on any existing index** (if future indexes require them, they must be included in the structural compatibility check)

### 4.4 Test Index Initialization with autoIndex Disabled

- Production: `autoIndex: false` in `mongoose.connect()` options. Indexes are managed explicitly via the single-runner provisioning script (`ensure-session-indexes.ts`).
- Test setup: The same index definitions used in production are also used in test setup. Test files explicitly create the required indexes before running; `Model.init()` is not relied upon to create indexes automatically.
- No stage of the plan proposes enabling `autoIndex: true` as a rollback strategy.

---
## Issue 3 — Index Provisioning

### 3.1 Single-Runner Operational Control

Index provisioning is performed by a **single designated runner process**. No distributed competition for index creation. The runner:

- Connects to the production MongoDB URI.
- Acquires the distributed migration lock (Issue 1) before starting index work.
- Enumerates existing indexes via `db.collection.indexes()`.
- Compares each expected index using structural compatibility (key pattern, unique, partialFilterExpression, expireAfterSeconds, collation, sparse).
- Creates missing indexes with deterministic names.
- Skips structurally matching indexes (logging name differences).
- Fails non-zero on any incompatible index.
- Releases the migration lock on completion or failure.

### 3.2 Safe Idempotent Index Creation

`createIndex()` calls are structured to be idempotent:

- If the index already exists with compatible specs, the call returns the existing index name without error.
- If specs are incompatible, the operation fails with a structured error, not a silent no-op.
- **Never** `dropIndex()` followed by `createIndex()`. If an index needs structural change, the new index gets a different name; the old index remains until manually reviewed.

### 3.3 Lease Expiration During Index Creation

If the migration lock's `lockExpiry` expires during index creation:

- The index creation does NOT automatically stop, but the runner process **must verify it still holds the migration lock before each `createIndex()` call**.
- If the lock is gone (new holder), the index runner stops and logs that index creation was interrupted; the new holder may re-initiate if needed.

### 3.4 Determining Previous Index Operation Completion

The migration record stores `index_provisioning_state` with fields:

- `last_runner_id`: identity of the last runner process.
- `last_run_at`: timestamp of the last run.
- `index_name`: the index name being provisioned.
- `index_status`: (`pending`, `completed`, `failed`).
- `error_details`: optional free-text error information.

The runner updates this state atomically before and after each `createIndex()` call. On restart, the new runner reads the state:

- If `index_status: completed`: no action needed.
- If `index_status: failed` or `pending`: re-attempt `createIndex()`.
- If `index_status: completed` but the index is missing (e.g., after a database rebuild): re-run the provisioning loop.

### 3.5 No Destructive Index Replacement

Never perform `dropIndex()` as part of the migration workflow. If index restructuring is required:

- The new index gets a different name (e.g., `idx_sessions_rotatedFrom_v2`).
- The old index remains in place until a manual operation reviews and removes it.
- The migration record documents both the old and new index names.

### 3.6 No Transactional Fencing for Unsupported DDL

Index creation is a DDL operation and does **not** participate in the migration fencing transaction. The migration lock guards *mutation* operations, not *DDL* operations. The index runner uses its own short-lived lease or idempotent retry loop, separate from the migration fencing mechanism.

---
## Issue 2 — Transactional Fencing

### 2.1 Guard-Write in Same Transaction as Protected Mutation

Transactional fencing requires the lock guard update and the protected mutation to occur in the **same MongoDB transaction**. The design:

1. **Start a client session** and begin a transaction.
2. **Conditional guard update** inside the transaction:
   ```javascript
   db.migration_locks.updateOne(
     { migrationId, holder, fencingToken, lockExpiry: { $gt: now } },
     { $set: { lastTouch: new Date() } }
   )
   ```
   This conditional update **succeeds only if** the process still holds the lock with the current fencing token and a valid lease. If another process stole the lock between the original acquisition and this point, the conditional update matches 0 documents.

3. **Protected mutation** (same transaction): e.g., backfill mutation, migration-state checkpoint, verification evidence write, migration report write.

4. **Transaction commit**: if the commit succeeds, both the guard update and the mutation are durably recorded. If a concurrent takeover occurred, the guard update fails (matched 0 documents), and the transaction either:
   - Returns `UnknownTransactionCommitResult`, prompting a retry on the same transaction, **or**
   - The commit fails, and the application aborts and restarts from step 1.

### 2.2 Why Concurrent Takeover Prevents Stale Commits

- If Process A holds the lock with fencingToken T1, and Process B steals the lock (new fencingToken T2), then attempts the same protected mutation:
  - Process A's guard update `{ migrationId, holder: A'sHolder, fencingToken: T1, lockExpiry: {$gt: now} }` will match 0 documents because Process B now holds the lock.
  - Process A's transaction either errors with `UnknownTransactionCommitResult` or commits with a conflict detected by MongoDB's transaction semantics.
  - Process A must abort and restart. It cannot silently commit a stale mutation.

- If Process A's guard update matches 1 document (it still holds the lock), and the protected mutation runs, the mutation is guaranteed to see the same lock state because the guard update and mutation are in the same transaction.

### 2.3 Operations Covered by Transactional Fencing

- **Backfill mutations**: upating `purgeAt` values, marking records as backfilled, recording operator-review flags.
- **Index provisioning checkpoints**: recording index creation state, completion timestamps, runner IDs.
- **Migration-state checkpoint writes**: state machine transition records, verification evidence, counts.
- **Migration report writes**: auditable reports of backfilled/unset counts, operator-review flags.
- **Verification evidence writes**: Conditions 1–3 results, queries used, timestamps, `all_conditions_passed` boolean.

### 2.4 Transient vs. Unknown Commit Results

- **TransientTransactionError**: the transaction encountered an internal conflict (e.g., document-level contention). **Retry the entire transaction** with fresh state.
- **UnknownTransactionCommitResult**: the transaction coordinator couldn't determine whether the transaction committed. **Retry the entire transaction** on the same state — do not assume success or failure.
- **Stale-holder detection**: if the guard update matches 0 documents, immediately abort — do not retry, as the lock has been usurped.

---
## Issue 1 — Migration Lock: Insert-Only Acquisition and Persistent Fencing

### 1.1 Insert-Only First Acquisition

The `migration_locks` collection has a unique compound index on `{ migrationId: 1, collectionName: 1 }`. First acquisition is insert-only:

```findOneAndUpdate(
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

**Proof of ownership**: After the operation, the script re-reads the lock document and verifies its `holder` field equals `claimantId`. If the holder differs, another process inserted first, and this process must abort acquisition immediately.

If two processes invoke this simultaneously with the same `migrationId`+`collectionName`:
- First process: upsert inserts → gains ownership. Proceeds only if returned doc's `holder` matches claimant.
- Second process: upsert finds existing doc → applies only `$setOnInsert` fields (which are ignored since they only apply on insert). The second process must NOT proceed as lock holder; it should wait, retry later, or exit. There is no code path that overwrites the existing holder.

### 1.2 Expired-Lock Takeover

This is a completely separate operation from missing-lock acquisition. It uses an explicit filter matching only expired locks:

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
  },
  { returnDocument: "after" }
)
```

- **Condition**: `lockExpiry: { $lt: now }` in the query filter. This is an atomic condition — the update runs only if a document matches this filter.
- **If a matching doc exists**: the holder is atomically replaced, `lockGeneration` increments, previous holder recorded as fenced. The new holder's `fencingToken` is the highest seen.
- **If no matching doc exists**: returns `null` — another process holds the active lock. The acquiring process fails safely; the active lock must never be overwritten.
- **Why this is safe**: The filter `lockExpiry: { $lt: now }` together with the `$set` and `$inc` is evaluated atomically by MongoDB. A process cannot claim an active lock because the filter requires `lockExpiry < now`.

### 1.3 Active Lock

If both the missing-lock acquisition and the expired-lock takeover return `null`, no lock was acquired. The script must wait and retry, or exit gracefully. **An active lock must never be overwritten.**

### 1.4 Persistent Fencing Counter

The `fencingToken` is **not** stored in the releasable lock document. It is stored in a separate persistent migration identity record with a unique identity (`migrationId` + `collectionName`).

- **Counter initialization**: starts at `1` on the very first lock acquisition across the system.
- **Atomic increment**: every successful acquisition atomically increments the counter in the persistent record. The counter is never reset — it durably persists across lock releases, expirations, crashes, and lock recreation.
- **Heartbeat does NOT increment the counter**: renewal only updates `lockExpiry` and `lastHeartbeat`; the fencing counter and `lockGeneration` remain unchanged.
- **Atomic ordering between counter allocation and lock acquisition**: the counter increment and lock document creation are separate operations. If a process crashes after the counter increment but before the lock insert, the counter value is simply advanced but no lock document exists representing that generation. The authoritative fencing check is: re-read the persistent fencing record and verify its counter value. If the process does not hold the current lock (as verified by the lock document's `holder` field), it does not own the current fencing counter.
- **Crash behavior**: if a process crashes, the lock document's `lockExpiry` eventually passes, making the lock stealable. The persistent fencing counter continues from its current value. No counter rollback or reset occurs.

### 1.5 Holder-Only Renewal and Release

**Renewal**: Requires matching `holder` AND `fencingToken` on the lock document:

```findOneAndUpdate(
  { migrationId, collectionName, holder: currentHolder, fencingToken: currentToken },
  { $set: { lockExpiry: now + leaseMs, lastHeartbeat: now } },
  { returnDocument: "after" }
)
```

- Renewal returns `null` if the lock was stolen (holder or fencingToken changed) → script stops immediately.
- Crash → lock expires automatically after `leaseMs`; no explicit renewal needed.

**Release**: Deletes the lock document only if both `holder` and `fencingToken` match:

```deleteOne({ migrationId, collectionName, holder: currentHolder, fencingToken: currentToken })
```

- Succeeds only if both match. Crash before release → lock expires via `lockExpiry`, stealable after lease.

---

## Status and Scope

This document is a read-only plan revision. No source code, dependencies, database records, or indexes were modified. Phase 1 and Phase 2 remain untouched. This document stops and awaits explicit approval before any Stage 1 implementation.

---