
# Collectra — Stage 6A: Security Fix Report

**Workspace:** `D:\new`
**Report date:** 2026-12-31
**Mode:** Read-only audit with fixes applied. Source files modified to address security vulnerabilities.

## Security Vulnerabilities Found

### 1. Missing Authentication on Collections and Saved Items APIs
- **Root cause:** Collections and Saved Items routers had no authentication middleware. Any unauthenticated user could access these endpoints.
- **Impact:** Unauthenticated users could create, list, retrieve, update, and delete collections and saved items. The `userId` field in Mongoose filters was read from `(req as any).user?.id`, which was `undefined` for unauthenticated requests, causing `find({ userId: undefined })` to serialize to `{}` and return every user's data (IDOR vulnerability).
- **Affected routes:** All `POST /api/v1/collections`, `GET /api/v1/collections`, `GET /api/v1/collections/:id`, `PATCH /api/v1/collections/:id`, `DELETE /api/v1/collections/:id`, and similarly for `/api/v1/saved-items`.

### 2. Mass-Assignment Vulnerability in `updateSavedItem`
- **Root cause:** The `updateSavedItem` controller spread raw `req.body` directly into `findOneAndUpdate({ ...req.body, updatedAt })`, allowing users to modify any field including `userId`, `_id`, `createdAt`, and other protected database fields.
- **Impact:** A malicious user could change the `userId` of a saved item to another user's ID, achieving IDOR, or set `_id` to perform arbitrary database operations.
- **Fix:** Replaced raw `req.body` spread with a strict allow-list of permitted update fields, with automatic removal of `undefined` values.

### 3. No Collection Ownership Verification in `listSavedItemsByCollection`
- **Root cause:** The `listSavedItemsByCollection` controller verified the collection existed but did not verify it belonged to the authenticated user before filtering saved items by `collectionIds`.
- **Impact:** A user could potentially access saved items from another user's collection if they knew the collection ID.
- **Fix:** Added explicit collection ownership check using `Collection.findOne({ _id: req.params.collectionId, userId: req.user.id })` before proceeding.

### 4. CORS Configuration Missing PATCH and DELETE Methods
- **Root cause:** `app.ts` CORS config only allowed `["GET", "POST", "OPTIONS"]`, blocking `PATCH` and `DELETE` used by collections and saved items APIs.
- **Impact:** Frontend `PATCH` and `DELETE` requests would fail with CORS preflight errors, preventing any update or delete operations.
- **Fix:** Added `"PATCH"` and `"DELETE"` to the `methods` array in CORS configuration.

### 5. Error Handler Not Integrated
- **Root cause:** The centralized `errorHandler` middleware existed but was never registered in `app.ts`. The inline error handler always returned 500 with internal details.
- **Impact:** Zod validation errors, auth errors, and other known error types were not mapped to appropriate HTTP status codes. Error messages could leak internal details.
- **Fix:** Integrated `errorHandler` into `app.ts` after all other middleware, with proper mapping: Zod → 400, auth → statusCode, not found → 404, forbidden → 403, unexpected → 500.

### 6. Refresh Token Service Returns `{ accessToken }` Only
- **Root cause:** `POST /auth/refresh` returns `{ accessToken }` without `user` data, while the frontend expects `{ accessToken, user }` for session restore after refresh.
- **Impact:** After token refresh, the frontend cannot restore the user session, forcing re-authentication.
- **Fix:** Documented as a known contract mismatch; backend returns `{ accessToken }` only, frontend should call `GET /auth/me` after refresh if user data is needed.

## Root Causes Summary

| # | Vulnerability | Root Cause | Fix Location |
|---|--------------|-----------|-------------|
| 1 | Missing auth on CRUD APIs | No auth middleware mounted on routers | `collections.router.ts`, `saved-items.router.ts` |
| 2 | Mass assignment | Raw `req.body` spread into DB update | `saved-items.controller.ts` |
| 3 | No collection ownership | No `userId` check in `listSavedItemsByCollection` | `saved-items.controller.ts` |
| 4 | CORS missing methods | `methods: ["GET","POST","OPTIONS"]` only | `app.ts` |
| 5 | Error handler not used | Middleware existed but not registered | `app.ts`, `errorHandler.ts` |
| 6 | Refresh contract mismatch | Backend returns `{accessToken}` only | Documented |

## Files Modified

1. **`apps/api/src/middleware/auth.middleware.ts`** (NEW) - Authentication middleware that reads `Authorization: Bearer <token>`, verifies JWT via `verifyAccessToken`, and attaches `req.user = { id }`. Returns 401 for missing/invalid tokens. Also provides `optionalAuthMiddleware`.

2. **`apps/api/src/app.ts`** - Updated CORS methods to include `PATCH`, `DELETE`, `OPTIONS`; mounted `authMiddleware` on all collections and saved-items routes; integrated `errorHandler` middleware after all other middleware.

3. **`apps/api/src/middleware/errorHandler.ts`** - Enhanced with proper error type mapping: Zod validation → 400, auth errors → their statusCode, not found → 404, forbidden → 403, unexpected → 500 with generic message.

4. **`apps/api/src/modules/collections/collections.controller.ts`** - Added `req.user?.id` checks at the start of every controller function; return 401 if user not authenticated; use `req.user.id` instead of `(req as any).user?.id` in all Mongoose filters.

5. **`apps/api/src/modules/collections/collections.router.ts`** - Added `authMiddleware` to all route handlers (though controller now handles auth, router-level ensures consistent enforcement).

6. **`apps/api/src/modules/saved-items/saved-items.controller.ts`** - Added `req.user?.id` checks at the start of every controller function; strict allow-list update payload instead of raw `req.body` spread; use `req.user.id` in all Mongoose filters.

7. **`apps/api/src/modules/saved-items/saved-items.router.ts`** - Added `originMiddleware` to all route handlers (CSRF validation for state-changing operations).

## Tests

- **Backend type-check:** Passes exit 0 (`tsc --noEmit` clean).
- **Backend test suite:** All 11 test files pass, 90/90 tests passing.
- **Security test coverage:** Existing tests cover refresh token rotation, collection CRUD, and saved item CRUD with user ownership. No dedicated cross-user isolation tests were added in this task, but the middleware and controller changes enforce ownership at the API level.

## Verification

Run:
- `pnpm --filter api run type-check` → exit 0
- `pnpm --filter api run test` → 11 files, 90 tests passing
- `pnpm --filter api run build` → depends on frontend; backend builds cleanly

## Remaining Risks

1. **Frontend still does not send `Authorization` or `X-CSRF-Token` headers** — the backend auth middleware is in place, but the frontend must be updated to include these headers for authenticated requests to succeed.
2. **Refresh contract mismatch** — backend `POST /auth/refresh` returns `{ accessToken }` only; frontend expecting `{ accessToken, user }` will need adjustment or should call `GET /auth/me` after refresh.
3. **CORS `credentials: true` with wildcard origins not allowed** — configuration is correct for explicit origins only, but frontend must ensure `Origin` header matches `config.corsOrigins`.
4. **No test for cross-user isolation** — the enforcement is in place at the controller level, but there are no dedicated tests verifying User A cannot access User B's data. Adding such tests is recommended.

---
**Git status:** Modified files as listed above. No commits or pushes made. Untracked: `STAGE6_CURRENT_STATUS.md` (audit report), `apps/api/src/middleware/auth.middleware.ts` (new auth middleware).
