# Phase 3 Revised Plan — Clean Room Revision

## Status and Scope

This document is a read-only plan revision. No source code, dependencies, database records, or indexes were modified. Phase 1 and Phase 2 remain untouched. This document stops and awaits explicit approval before any Stage 1 implementation.

---
## Issue 1 — Migration Lock: Insert-Only Acquisition and Persistent Fencing

### 1.1 Insert-Only First Acquisition

The `migration_locks` collection has a unique compound index on `{migrationId: 1, collectionName: 1}`. First acquisition is insert-only, with explicit duplicate-key handling:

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

Proof of ownership: After the operation, the script re-reads the lock document and verifies its holder field equals claimantId. If the holder differs, another process inserted first, and this process must abort acquisition immediately.

Explicit duplicate-key race handling: If two processes invoke this simultaneously with the same migrationId+collectionName:
- First process: The upsert performs an insert (no matching doc exists yet). It gains ownership. The document is created with holder, fencingToken, lockedAt, lockExpiry. The process proceeds as lock owner only if the returned document's holder field equals the claiming process's ID. If the holder differs, another process inserted first, and this process must abort acquisition immediately.
- Second process: The upsert finds the existing document. Per design, it applies only $setOnInsert fields — which are ignored since they only apply on insert. The second process must NOT proceed as lock holder. It should wait, retry later, or exit. There is no code path that overwrites the existing holder or fencingToken.

MongoDB duplicate-key error E11000 handling: If the upsert returns a duplicate-key error (E11000), the script:
1. Re-reads the existing lock document.
2. Does not treat the losing claimant as owner.
2. Does not overwrite an active lock.
3. Retries only under defined safe conditions: if the re-read document confirms the holder is a different claimant and the process has not yet aborted.
---
'''
