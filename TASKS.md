# Phase 1 Checklist

## Completed Tasks

- [x] Initialize Git repository
- [x] Install pnpm
- [x] Create root package.json with workspace scripts
- [x] Create pnpm-workspace.yaml
- [x] Create turbo.json with build pipeline
- [x] Create tsconfig.base.json with strict TypeScript settings
- [x] Create .gitignore
- [x] Create .env.example
- [x] Create README.md
- [x] Create TASKS.md
- [x] Create docs/ARCHITECTURE.md
- [x] Create docs/DATABASE.md
- [x] Create docs/API.md
- [x] Create docs/SECURITY.md
- [x] Create docs/EXTENSION.md
- [x] Create packages/shared-types
- [x] Create packages/validation
- [x] Create packages/api-contracts
- [x] Create apps/web (React + Vite + Tailwind)
- [x] Create apps/extension (WXT + Manifest V3)
- [x] Create apps/api (Express + TypeScript)
- [x] Install workspace dependencies
- [x] Run type checking
- [x] Run linting
- [x] Run production builds
- [x] Test backend health endpoint
- [x] Verify Chrome extension production build

# Phase 2 — Database Finalization & Test Recovery

## Status: Implemented & verified

## Completed

- [x] Database connection infrastructure (`apps/api/src/database/connection.ts`)
- [x] Five Mongoose models under `apps/api/src/database/models/`:
  - [x] User
  - [x] Collection
  - [x] SavedItem
  - [x] Integration
  - [x] SyncEvent
- [x] Model indexes implemented (unique email, user-scoped compounds, idempotency)
- [x] Shared database types (`@monorepo/shared-types`)
- [x] Zod validation schemas (`@monorepo/validation`)
- [x] 41 model tests under `apps/api/src/database/__tests__/`:
  - [x] User.test.ts (10)
  - [x] Collection.test.ts (6)
  - [x] SavedItem.test.ts (10)
  - [x] Integration.test.ts (7)
  - [x] SyncEvent.test.ts (8)

## Verification (complete)

- [x] Recover MongoDB memory server binary download/cache
- [x] Run all 41 model tests (41 passed, 0 failed, 0 skipped)
- [x] pnpm turbo run type-check (6/6 packages)
- [x] pnpm turbo run lint (passed)
- [x] pnpm --filter @monorepo/api build (passed)
- [x] pnpm turbo run build (6/6 packages)

## Not Implemented (out of scope for Phase 2)

- [ ] API business routes (only `/api/v1/health` exists)
- [ ] Rate limiting
- [ ] Encrypted extension storage

## Notes

- Tests exist but have **not yet passed**. Do not mark as passed until verification succeeds.
- Outdated "database schemas/indexes still planned" claims removed from docs/DATABASE.md.