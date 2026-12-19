/**
 * Shared, authoritative index definitions for all existing Mongoose models.
 * This single source of truth ensures test and production provisioning use identical
 * index key patterns, uniqueness constraints, and TTL settings.
 *
 * Rules:
 * - Index names are informational; structurally compatible indexes with different
 *   names are accepted and logged (per structural compatibility check).
 * - Do not remove, rename, or structurally alter existing indexes without verified
 *   compatibility and an explicit reason (safety boundary).
 * - TTL indexes (expireAfterSeconds) are defined here but the actual TTL activation
 *   is gated behind Stage 2. Stage 1 creates the index definitions but does not
 *   enable the TTL monitor for Session purgeAt indexes.
 * - `sparse` and `collation` are not used by any existing index; if future indexes
 *   require them, they must be included in the structural compatibility check.
 */

// User indexes
export const USER_INDEXES = [
  {
    key: { email: 1 },
    options: { unique: true },
    name: "idx_users_email_unique",
  },
];

// Collection indexes
export const COLLECTION_INDEXES = [
  {
    key: { userId: 1, createdAt: -1 },
    options: {},
    name: "idx_collections_userId_createdAt",
  },
  {
    key: { parentId: 1 },
    options: {},
    name: "idx_collections_parentId_1",
  },
  {
    key: { userId: 1, parentId: 1 },
    options: {},
    name: "idx_collections_userId_parentId",
  },
];

// SavedItem indexes
export const SAVEDITEM_INDEXES = [
  {
    key: { userId: 1, capturedAt: -1 },
    options: {},
    name: "idx_savedItems_userId_capturedAt",
  },
  {
    key: { userId: 1, platform: 1 },
    options: {},
    name: "idx_savedItems_userId_platform",
  },
  {
    key: { userId: 1, contentType: 1 },
    options: {},
    name: "idx_savedItems_userId_contentType",
  },
  {
    key: { userId: 1, tags: 1 },
    options: {},
    name: "idx_savedItems_userId_tags",
  },
  {
    key: { collectionIds: 1 },
    options: {},
    name: "idx_savedItems_collectionIds",
  },
];

// Integration indexes
export const INTEGRATION_INDEXES = [
  {
    key: { userId: 1 },
    options: {},
    name: "idx_integrations_userId_1",
  },
  {
    key: { userId: 1, platform: 1 },
    options: { unique: true },
    name: "idx_integrations_userId_platform_unique",
  },
];

// SyncEvent indexes
export const SYNCEVENT_INDEXES = [
  {
    key: { userId: 1, createdAt: -1 },
    options: {},
    name: "idx_syncEvents_userId_createdAt",
  },
  {
    key: { eventId: 1 },
    options: { unique: true },
    name: "idx_syncEvents_eventId_unique",
  },
  {
    key: { userId: 1, eventId: 1 },
    options: {},
    name: "idx_syncEvents_userId_eventId",
  },
  {
    key: { status: 1, createdAt: 1 },
    options: {},
    name: "idx_syncEvents_status_createdAt",
  },
];

// Session indexes (S1–S5 are non-TTL; S6 is TTL gated for Stage 2 only)
export const SESSION_INDEXES = [
  // S1: userId
  {
    key: { userId: 1 },
    options: {},
    name: "idx_sessions_userId_1",
  },
  // S2: familyId
  {
    key: { familyId: 1 },
    options: {},
    name: "idx_sessions_familyId_1",
  },
  // S3: refreshTokenHash (unique)
  {
    key: { refreshTokenHash: 1 },
    options: { unique: true },
    name: "idx_sessions_refreshTokenHash_unique",
  },
  // S4: rotatedFrom (unique, partial filter)
  {
    key: { rotatedFrom: 1 },
    options: {
      unique: true,
      partialFilterExpression: {
        rotatedFrom: { $type: "string" },
      },
    },
    name: "idx_sessions_rotatedFrom_unique_partial",
  },
  // S5: expiresAt (non-TTL key pattern; TTL expireAfterSeconds gated for Stage 2)
  {
    key: { expiresAt: 1 },
    options: {},
    name: "idx_sessions_expiresAt_1",
  },
  // S6: purgeAt (TTL index — Stage 2 only, creation prevented in Stage 1)
  // Kept in the shared definitions for authoritative reference but NOT created
  // by Stage 1 provisioning. The expireAfterSeconds: 0 TTL activation is Stage 2.
  {
    key: { purgeAt: 1 },
    options: { expireAfterSeconds: 0 },
    name: "idx_sessions_purgeAt_ttl_0",
    ttlGated: true,
  },
];

// RefreshTokenRecovery indexes
export const REFRECOVERY_INDEXES = [
  // R1: sourceTokenHash (unique)
  {
    key: { sourceTokenHash: 1 },
    options: { unique: true },
    name: "idx_recovery_sourceTokenHash_unique",
  },
  // R2: expiresAt (TTL)
  {
    key: { expiresAt: 1 },
    options: { expireAfterSeconds: 0 },
    name: "idx_recovery_expiresAt_ttl_0",
  },
];

// Export all index groups as a flat map keyed by model name for easy lookup
export const ALL_MODEL_INDEXES = {
  User: USER_INDEXES,
  Collection: COLLECTION_INDEXES,
  SavedItem: SAVEDITEM_INDEXES,
  Integration: INTEGRATION_INDEXES,
  SyncEvent: SYNCEVENT_INDEXES,
  Session: SESSION_INDEXES,
  RefreshTokenRecovery: REFRECOVERY_INDEXES,
};