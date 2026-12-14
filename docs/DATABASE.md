# Database Architecture

## Implemented Database Infrastructure

- **Database**: MongoDB
- **ODM**: Mongoose (^8.12.1)
- **Connection**: Managed by backend API (`apps/api`) via `src/database/connection.ts`
- **Connection string**: Environment-variable-driven (`DATABASE_URL`), defaulting to `mongodb://localhost:27017/monorepo_dev`

## Design Principles

- Connection pooling for production
- Environment-variable-driven connection string (`DATABASE_URL`)
- Graceful connection handling on application startup/shutdown
- Connection-state guarding to prevent duplicate concurrent connections

## Models (Implemented, Phase 2)

Five Mongoose models exist under `apps/api/src/database/models/`:

| Model | File | Key Indexes |
|-------|------|-------------|
| User | `User.ts` | `{ email: 1 }` unique |
| Collection | `Collection.ts` | `{ userId: 1, createdAt: -1 }`, `{ parentId: 1 }`, `{ userId: 1, parentId: 1 }` |
| SavedItem | `SavedItem.ts` | `{ userId: 1, capturedAt: -1 }`, `{ userId: 1, platform: 1 }`, `{ userId: 1, contentType: 1 }`, `{ userId: 1, tags: 1 }`, `{ collectionIds: 1 }` |
| Integration | `Integration.ts` | `{ userId: 1 }`, `{ userId: 1, platform: 1 }` unique |
| SyncEvent | `SyncEvent.ts` | `{ userId: 1, createdAt: -1 }`, `{ eventId: 1 }` unique, `{ userId: 1, eventId: 1 }`, `{ status: 1, createdAt: 1 }` |

Each model exports a Document type, a Model type (with statics where applicable), and a Mongoose model instance. Document types are composed from shared TypeScript entities in `@monorepo/shared-types`.

## Shared Types and Validation

- **Shared database types** (`packages/shared-types/src/database.ts`): `UserEntity`, `CollectionEntity`, `SavedItemEntity`, `IntegrationEntity`, `SyncEventEntity`, plus `Platform`, `ContentType`, `ActionType`, `CaptureMethod`, `IntegrationStatus`, `SyncEventStatus` enums.
- **Zod validation schemas** (`packages/validation/src/database.ts`): create schemas and enum schemas for all five collections, plus pagination schema.

## Tests

41 model tests exist under `apps/api/src/database/__tests__/` across five files (`User.test.ts`, `Collection.test.ts`, `SavedItem.test.ts`, `Integration.test.ts`, `SyncEvent.test.ts`). Tests run against an in-memory MongoDB via `mongodb-memory-server` and Vitest. Tests have **not yet passed** — verification is pending (see TASKS.md Phase 2 status).

## Out of Scope for Phase 2

- API business routes (only `/api/v1/health` is implemented).
- Rate limiting.
- Encrypted extension storage.