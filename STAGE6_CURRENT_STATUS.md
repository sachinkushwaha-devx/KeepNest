# Collectra — Stage 6: Current Status (Fresh Read-Only Audit)

**Workspace:** `D:\new`
**Audit date:** 2026-12-30
**Mode:** Read-only audit. No source files were modified, created, deleted, or overwritten. No commits or pushes were made. Only this report file (`STAGE6_CURRENT_STATUS.md`) was written.
**Supersedes:** the earlier "Collectra — Stage 7: Final Verification Report" and the earlier, incomplete draft of this file (which wrongly claimed a fully clean tree and only covered 3 of the 9 required sections).

> **Note on concurrent workspace activity:** When the audit started, HEAD was `7e40829` and the tree was dirty (12 modified files + untracked `apps/web/errors.txt`). Mid-audit, those exact 13 files were committed externally as `f19e25c` and a partial `STAGE6_CURRENT_STATUS.md` appeared. All findings below were re-verified against the post-commit working tree. The audit itself changed nothing in Git.

---

## 1. Verified Repository State

| Check | Result |
|-------|--------|
| `git branch --show-current` | `master` (tracking `origin/master`) |
| `git log -1 --oneline` | `f19e25c feat(web): implement frontend authentication and collection management` |
| `git status --short` | `?? STAGE6_CURRENT_STATUS.md` (this report only) |
| `git diff --stat` | Empty — no unstaged changes to tracked files |
| `git diff --cached --stat` | Empty — nothing staged |

**Modified tracked files:** none.
**Staged files:** none.
**Untracked files:** `STAGE6_CURRENT_STATUS.md` (this required report).

**Conclusion:** The tracked working tree is clean; the only untracked item is this report. Do **not** describe the tree as having "no untracked files" — that was the contradiction in the earlier draft.

**What HEAD `f19e25c` contains** (the commit made externally during the audit):
- `A apps/web/errors.txt` (0 bytes — leftover artifact, should be deleted)
- `M apps/web/package.json`, `M package.json`, `M pnpm-lock.yaml`
- `M apps/web/src/App.tsx`, `src/api/apiClient.ts`, `src/components/Dashboard.tsx`, `src/hooks/useAuth_fixed.ts`, `src/pages/CollectionsPage.tsx`, `LoginPage.tsx`, `RegisterPage.tsx`, `SavedItemsPage.tsx`, `SettingsPage.tsx`
- Diffstat: 13 files changed, 147 insertions(+), 487 deletions(-)

Recent history: `f19e25c` → `7e40829` → `cd33c2c` → `fe594c7` → `aefaa30`.

---

## 2. Frontend Dependencies

### Files inspected
- `apps/web/package.json`
- `pnpm-workspace.yaml`
- `pnpm-lock.yaml`
- `apps/web/tsconfig.json`
- `apps/web/vite.config.ts`

### Installed / resolvable (verified in `apps/web/node_modules`)

| Package | Declared | Installed |
|---------|----------|-----------|
| `axios` | `^1.23.0` | 1.23.0 ✅ |
| `react` / `react-dom` | `^18.3.1` | 18.3.1 ✅ |
| `react-router-dom` | `^7.18.8` | 7.18.8 ✅ |
| `zustand` | `^5.1.1` | 5.1.1 ✅ |
| `vite` (dev) | `^6.1.1` | 6.4.6 ✅ |
| `typescript` (dev) | `^5.8.2` | 5.9.3 ✅ |
| `@monorepo/api-contracts` | `workspace:*` | 1.0.0 ✅ |
| `@monorepo/shared-types` | `workspace:*` | 1.0.0 ✅ |

**Axios, React Router and all declared runtime dependencies are installed and resolvable.** No TS error mentions `axios` or `react-router-dom`.

### Dependency / configuration issues
1. **Unresolved `@monorepo/api` deep import (build blocker).** `src/hooks/useAuth_fixed.ts:4` imports `loginSchema, registerSchema` from `@monorepo/api/src/modules/auth/auth.validation`. `@monorepo/web` does not depend on `@monorepo/api`; `apps/web/node_modules/@monorepo` contains only `api-contracts` and `shared-types` → **TS2307**.
2. **`zod` is not a dependency of `@monorepo/web`** (not in `package.json`, not present in `apps/web/node_modules`). The auth schemas live only in `apps/api/src/modules/auth/auth.validation.ts` and are not exported from `@monorepo/api-contracts`, `@monorepo/shared-types`, or `@monorepo/validation` (the `packages/validation` package only exports `paginationSchema`, `baseEntitySchema`, and database schemas). So even a "clean" re-export needs a proper shared home.
3. **`zustand` was added to the root `package.json` dependencies** (by `f19e25c`) although it is only used by `apps/web`. Workspace hygiene issue; it belongs in `apps/web` only.
4. **`apps/web/errors.txt`** — empty 0-byte file committed at HEAD; leftover debug artifact.
5. **`.env.example` is at `apps/web/src/.env.example`** with `VITE_API_URL=http://localhost:3000/api/v1`. Vite loads `.env*` from the project root (`apps/web/`), not `src/`. No `.env` file exists in `apps/web`, so the app silently falls back to the hardcoded default in `apiClient.ts`.
6. **No frontend test tooling** — no `test` script in `apps/web/package.json`, no `vitest.config.*` / `jest.config.*`, no `*.test.*` / `*.spec.*` files.
7. **Stale build output** — `apps/web/dist/` exists but is dated 14-12-2026 (gitignored). It was not produced by this audit's build (which failed).

### Config notes
- `pnpm-workspace.yaml`: packages `apps/*`, `packages/*`; `allowBuilds` for `argon2`, `esbuild`, `mongodb-memory-server`. pnpm `12.29.0`.
- `tsconfig.json`: `strict`, `noUnusedLocals`, `noUnusedParameters`, `noUncheckedIndexedAccess`, `noPropertyAccessFromIndexSignature`, `noImplicitOverride`, `moduleResolution: "bundler"`, `jsx: "react-jsx"`, `types: ["vite/client"]`; path aliases `@`, `api`, `hooks`, `components`, `pages` (currently unused by imports); references `packages/shared-types` and `packages/api-contracts`.
- `vite.config.ts`: React plugin, alias `@` → `./src`, dev server port 5173.

---

## 3. Actual Frontend Implementation (per-file classification)

| File | Classification | Evidence |
|------|----------------|----------|
| `src/App.tsx` | **PARTIAL / BROKEN (runtime)** | `useNavigate()` and `useLocation()` are called at the top of `App`, but `<Router>` is rendered inside `App`'s own JSX and `main.tsx` renders `<App />` **without** a Router wrapper → React Router throws `useNavigate() may be used only in the context of a <Router> component` on first render. Also: `useAuthValue()` returns a non-reactive `getState()` snapshot, so `isLoading` (initially `true`) never updates visually → early `return Loading...` is permanent even if Router were fixed. `useEffect` calls `refreshSession()` and `logout`. Imports `./hooks/useAuth_fixed`. Routes exist only for `/login`, `/register`, `/dashboard`, `/collections`, `/saved-items`, `/settings`, `/` → dashboard. Links/navigations to `/collections/:id` and `/collections/create` have no matching route. No fallback redirect for `/` when unauthenticated. Duplicate `./styles/index.css` import (also in `main.tsx`). |
| `src/api/apiClient.ts` | **PARTIAL / BUGS** | Axios instance `baseURL = VITE_API_URL || "http://localhost:3000/api/v1"`, `withCredentials: true`, `timeout: 15000`. Every method path **also** begins with `/api/v1/...` → effective URL `http://localhost:3000/api/v1/api/v1/...` → every request 404s against the backend (routes are mounted at `/api/v1/...`). No request/response interceptors: never attaches `Authorization: Bearer`, never reads the `csrfToken` cookie or sends `X-CSRF-Token`. `collections` exposes only `list`, `create`, `delete` (no `get`, no `update`). `savedItems.list(collectionId)` calls `/api/v1/collections/:id/saved-items` (backend route is `/api/v1/saved-items/collection/:collectionId`) or `/api/v1/saved-items` when no id (backend has **no** list-all route). `savedItems` exposes `list`, `create`, `delete`, `get` (no `update`). `auth` exposes `login`, `register`, `refresh`, `logout`, `me` (no `logoutAll`). Methods return `response.data` raw, while backend wraps payloads as `{ data, message }` and lists as `{ data: { data, total, page, limit, totalPages }, message }` — callers do not unwrap consistently. |
| `src/hooks/useAuth.ts` | **MISSING** | File does not exist. `apps/web/src/hooks/` contains only `useAuth_fixed.ts` and `useToast.ts`. All consumers import `useAuth_fixed` (or, in `SettingsPage`, nothing at all). |
| `src/hooks/useAuth_fixed.ts` | **PARTIAL / BROKEN** | Zustand `persist` store (`collectra-auth`, `partialize` keeps only `user` + `isAuthenticated` — `accessToken` is memory-only). Line 4 unresolved `@monorepo/api/...` import (TS2307). Unused imports `useNavigate`, `useToast` (TS6133). `login`/`register` call `api.post('/api/v1/auth/login')` (double prefix, plus parse request with the unresolvable schema) and return `{ success, error }` — they never throw. Store `login`/`register`/`refreshSession` set `{ user, isAuthenticated: true, accessToken }`; `refreshSession` destructures `{ accessToken, user }` from `POST /refresh`, but the backend returns only `{ accessToken }` → `user` becomes `undefined`. `refreshSession`/`logout`/`me` send no `Authorization` header and no `X-CSRF-Token` header → `refresh`/`logout` 403 (CSRF), `me` 401, `logoutAll` 401. `logoutAll` does not exist at all. `checkAuth` exists but is never called. `useAuthValue()` returns a `useAuth.getState()` snapshot — **not reactive**, so components never re-render when auth state changes. Login/Register do not persist or attach the returned access token to later requests. |
| `src/hooks/useToast.ts` | **PARTIAL** | Local `useState` per caller; returns `{ showToast, toasts }`. No component anywhere renders `toasts`, and each component instance has its own isolated state. Toasts are therefore invisible in the UI. |
| `src/pages/LoginPage.tsx` | **PARTIAL** | Controlled email/password form, loading state, calls `login(email, password)`. Bug: `await login(...)` resolves `{ success: false, error }` on failure and never throws, so the `catch` branch is dead; it always shows "Login successful!" and navigates to `/dashboard` even on invalid credentials. Success toast is invisible (above). Uses `<a href="/register">` (full page reload). |
| `src/pages/RegisterPage.tsx` | **PARTIAL** | Name/email/password form (`minLength=8`), calls `register(...)`. Same ignored-result bug: always success toast + navigate to `/login` even on failure. Backend register already authenticates the user (201 + cookies + token); navigating to `/login` while `isAuthenticated` is true conflicts with App's redirect effect. |
| `src/components/Dashboard.tsx` | **PARTIAL / BROKEN** | Variable shadowing: `const [collections, setCollections] = useState<any[]>([])` shadows the imported `collections` API object → `collections.list()/create()/delete()` are called on an array (TS2339 at runtime too). `loadCollections` is defined **inside** the mount `useEffect`, then referenced by `handleCreateCollection` / `handleDeleteCollection` outside that scope (TS2552 `Cannot find name 'loadCollections'`). `setCollections(response || [])` receives `{ data: { data: [...] }, message }`, not an array → later `collections.map(...)` would throw. `handleCreateCollection` and `handleDeleteCollection` are never wired to any UI (no create form, no delete button). Unused `user`, `isLoading`, `logout`, `refreshSession` (TS6133). "View Details" navigates to `/collections/:id`, which has no route. "Saved Items" card only checks `collections.length`. |
| `src/pages/CollectionsPage.tsx` | **PARTIAL / BROKEN** | Same `collections` state vs imported API shadowing (TS2339/TS2552). Create form handler uses `e.target.elements` on `React.FormEvent` (TS2339 ×5: `Property 'elements' does not exist on type 'EventTarget'`) and assigns to optional-chained fields `descriptionInput?.value = ""` etc. (TS2779 ×4). `handleDeleteCollection` is never wired (no delete button rendered). Links to `/collections/create` (no such route; the form is inline on this page) and navigates to `/collections/:id` (no route). Renders `collection.collectionIds?.length` (Collection model has no `collectionIds` field — always 0) and `new Date(collection.createdAt)` (would render invalid date if `createdAt` missing). |
| `src/pages/SavedItemsPage.tsx` | **PARTIAL / BROKEN** | Does **not** import or use the `savedItems` API at all; imports only `collections` from `apiClient` plus a `collections` state array (shadowing). Load path calls `collections.get(`/collection/${selectedCollection}`)` — `collections.get` does not exist, and it would produce `/api/v1/collections/collection/:id`. Create path calls `collections.create(itemData)` (creates a *collection* with saved-item fields → Zod `name` missing). Delete path (`handleDeleteSavedItem`, never rendered) calls `collections.delete(id)` — would delete a **collection** by a saved-item id. "All Collections" sets the list to `[]` (and backend has no list-all saved-items endpoint). Form is minified into single lines; `e.target.elements` errors ×10 (TS2339); `captureMethod` select exists but is never included in `itemData`; `collectionIds` is never sent and is not accepted by `createSavedItemSchema`, so items can never be linked to a collection. Select option values are valid per Zod (`platform` web/youtube/instagram/tiktok/twitter; `contentType` article/video/image/bookmark; `actionType` save/like/view/bookmark). No saved-items list is ever rendered (only an empty-state paragraph). `navigate`, `user`, `handleDeleteSavedItem` unused. |
| `src/pages/SettingsPage.tsx` | **BROKEN (compile + runtime)** | Line 3 imports `useAuthValue` but never uses it; line 7 calls `const { logout, logoutAll, user, isAuthenticated } = useAuth();` — `useAuth` is neither imported nor defined (`TS2304 Cannot find name 'useAuth'`), and the store has no `logoutAll`. `handleLogout`/`handleLogoutAll` ignore the `{ success }` result (`logout()` never throws) and always toast success. `logoutAll` backend endpoint requires `Authorization: Bearer`, which nothing sends. |

**Overall:** Frontend integration is **not complete**. Of the requested files: 1 MISSING (`useAuth.ts`), 6 PARTIAL/BROKEN, 1 PARTIAL (`useToast`), 0 COMPLETE. The app cannot currently compile or run (`tsc` fails; first render throws outside `<Router>`).

---

## 4. Backend Integration Verification

### Mounting (`apps/api/src/app.ts`)
`/api/v1` health, `/api/v1/auth`, `/api/v1/collections`, `/api/v1/saved-items`. JSON body parser, cookie parser, CORS, global rate limit (100 req/min), 404 handler, inline error handler.

### Auth routes (`auth.router.ts` + `auth.controller.ts`)
| Backend route | Middleware | Response | Frontend call | Match |
|---|---|---|---|---|
| `POST /api/v1/auth/register` | `originMiddleware`, rate limit | 201 `{ user: {id,name,email,createdAt}, accessToken }` + `refreshToken` (HttpOnly) and `csrfToken` (readable) cookies | `useAuth_fixed` posts to `/api/v1/auth/register` on baseURL `.../api/v1` → **`/api/v1/api/v1/auth/register`** | ❌ URL mismatch; body `{name,email,password}` OK; response shape OK |
| `POST /api/v1/auth/login` | `originMiddleware`, rate limit | 200 `{ user: {id,name,email}, accessToken }` + cookies | same double prefix | ❌ URL mismatch; body OK; response shape OK |
| `POST /api/v1/auth/refresh` | `originMiddleware`, **`csrfMiddleware`** | 200 `{ accessToken }` only | same double prefix; no `X-CSRF-Token`; expects `{ accessToken, user }` | ❌ URL, ❌ 403 CSRF, ❌ response contract mismatch (`user` missing) |
| `POST /api/v1/auth/logout` | `originMiddleware`, **`csrfMiddleware`** | 200 `{ message }` | same double prefix; no CSRF header | ❌ URL, ❌ 403 CSRF |
| `POST /api/v1/auth/logout-all` | `originMiddleware`; requires `Authorization: Bearer` | 200 `{ message }` | **Not implemented in frontend** (`apiClient.auth` has no `logoutAll`, store has no `logoutAll`) | ❌ MISSING in frontend |
| `GET /api/v1/auth/me` | `originMiddleware`; requires `Authorization: Bearer` | 200 `{ user: {id,name,email} }` | `useAuth_fixed.checkAuth` → double prefix, no `Authorization` header, never called | ❌ URL, ❌ 401 |

- `registerSchema`: `name` 1–100, `email` (`emailSchema` from `@monorepo/validation`), `password` 8–128. `loginSchema`: `email`, `password` min 1. Frontend's copy of the schemas is the same code (imported from backend source), so rules agree — but the import does not resolve and the package boundary is wrong.
- `csrfMiddleware` requires header `x-csrf-token` matching `Session.csrfTokenHash` looked up by the `refreshToken` cookie. The frontend has **no** code that reads the non-HttpOnly `csrfToken` cookie or sets this header.

### Collections routes (`collections.router.ts` + `collections.controller.ts`)
| Backend route | Middleware | Login required? | Response | Frontend call | Match |
|---|---|---|---|---|---|
| `POST /api/v1/collections` | `originMiddleware` only | **No auth middleware** | 201 `{ data: collection, message }` | `collections.create` → `/api/v1/api/v1/collections` | ❌ double prefix; field names match (`name`, `description`, `icon`, `color`, `isDefault`) |
| `GET /api/v1/collections?page&limit` | `originMiddleware` only | No | 200 `{ data: { data:[...], total, page, limit, totalPages }, message }` | `collections.list` → double prefix; callers treat `response` as array | ❌ prefix; ❌ response unwrapping (`response.data.data`) |
| `GET /api/v1/collections/:id` | `originMiddleware` only | No | `{ data: collection, message }` | **Not implemented** in `apiClient` | ❌ MISSING |
| `PATCH /api/v1/collections/:id` | `originMiddleware` only | No | `{ data: collection, message }` | **Not implemented** in `apiClient`; CORS blocks PATCH | ❌ MISSING |
| `DELETE /api/v1/collections/:id` | `originMiddleware` only | No | `{ data: { id }, message }` | `collections.delete` → double prefix; CORS blocks DELETE; UI never calls it | ❌ prefix, ❌ CORS |

Zod: `createCollectionSchema` (`name` 1–100 required, `description` ≤500 opt, `icon` URL opt, `color` ≤20 opt, `isDefault` bool default false); `updateCollectionSchema` all optional. Frontend's create payload matches; when `description`/`icon`/`color` are empty strings the URL/format rules apply only to `icon` (empty string fails `.url()` unless omitted — the form sends `""` for blank fields) → likely 400/500 on blank optional fields.

### Saved Items routes (`saved-items.router.ts` + `saved-items.controller.ts`)
| Backend route | Middleware | Login required? | Response | Frontend call | Match |
|---|---|---|---|---|---|
| `POST /api/v1/saved-items` | `originMiddleware` only | No | 201 `{ data, message }` | `savedItems.create` → double prefix; `SavedItemsPage` calls `collections.create` instead | ❌ |
| `GET /api/v1/saved-items/collection/:collectionId` | `originMiddleware` only | No | `{ data: { data:[...], total, page, limit, totalPages }, message }` | `savedItems.list` builds `/api/v1/collections/:id/saved-items` (wrong path + double prefix); page calls `collections.get` | ❌ |
| (no list-all endpoint) | — | — | — | `savedItems.list()` without id calls `/api/v1/saved-items` → 404 | ❌ backend gap / frontend expectation |
| `GET /api/v1/saved-items/:id` | `originMiddleware` only | No | `{ data, message }` | `savedItems.get` (unused, double prefix) | ❌ |
| `PATCH /api/v1/saved-items/:id` | `originMiddleware` only | No | `{ data, message }` | **Not implemented** in frontend; CORS blocks PATCH; backend does not validate | ❌ |
| `DELETE /api/v1/saved-items/:id` | `originMiddleware` only | No | `{ data: { id }, message }` | `savedItems.delete` (unused, double prefix); page calls `collections.delete` | ❌ |

Zod: `createSavedItemSchema` — `title` 1–200, `description` ≤1000 opt, `originalUrl` URL, `canonicalUrl` URL opt, `platform` enum (youtube, instagram, tiktok, twitter, pinterest, amazon, shopify, ebay, udemy, coursera, spotify, apple_music, web, other), `contentType` enum (video, image, article, shopping, music, learning, bookmark), `actionType` enum (save, like, follow, bookmark, purchase, view), `thumbnailUrl` URL opt, `metadata` record default `{}`, `tags` string[] default `[]`, `captureMethod` enum automatic|manual default manual. **No `collectionIds` field**, so a saved item created through the API can never be attached to a collection; `listSavedItemsByCollection` filters on `collectionIds: collectionId`, so it would always return empty. **`updateSavedItem` performs no validation at all** — it passes `{ ...req.body, updatedAt }` straight into `findOneAndUpdate`.

### CSRF middleware
- Applied to: `POST /auth/refresh`, `POST /auth/logout`.
- **Not applied** to `POST /auth/logout-all` (Bearer-authenticated by design), `POST /auth/register`, `POST /auth/login` (no session yet — acceptable), and **not applied to any collections or saved-items route** (cookie-authenticated context exists because `withCredentials: true`, yet no CSRF check).
- `originMiddleware` allows requests with **no `Origin` header** (`next()` on `!origin`). Browser requests from `http://localhost:5173` pass only if `CORS_ORIGINS` includes that origin (`.env.example` lists it; code default is `[]`).

### CORS (`app.ts`)
`origin: config.corsOrigins` (from `CORS_ORIGINS` CSV, default `[]`), `credentials: true`, `methods: ["GET", "POST", "OPTIONS"]`, `allowedHeaders: ["Content-Type", "Authorization", "X-CSRF-Token"]`.
- **`PATCH` and `DELETE` are missing from `methods`** → browser preflights for collection/saved-item update and delete will be blocked.
- Origin list has no safe local default in code; it relies entirely on environment configuration.

### Error handling
`app.ts` defines its own terminal error handler that **always** responds `500 { error: "Internal Server Error" }`, ignoring `err.statusCode`/`err.code`. Auth errors created with `createAuthError(401|403|409, …)` and every Zod `ZodError` from controllers therefore surface as HTTP 500. A correct `errorHandler` exists in `src/middleware/errorHandler.ts` (respects `statusCode` and `code`) but is **not imported or used** by `app.ts`.

### Summary of backend contract mismatches
1. All frontend URLs are double-prefixed (`/api/v1/api/v1/...`).
2. No `Authorization` header is ever sent although the backend requires Bearer for `/auth/me` and `/auth/logout-all`; the access token is not persisted or attached.
3. No `X-CSRF-Token` header is ever sent although `/auth/refresh` and `/auth/logout` require it.
4. `/auth/refresh` returns `{ accessToken }`; the frontend expects `{ accessToken, user }`.
5. Saved-items list URL and method selection are wrong in the frontend; the create/edit/delete paths use the collections API.
6. Response envelopes are not unwrapped (`{ data: { data, ... } }`).
7. Backend collections and saved-items routes have **no authentication/authorization at all**.
8. Backend PATCH/DELETE are unusable from the configured browser origin (CORS `methods`).
9. Backend has no list-all saved-items endpoint and no way to set `collectionIds` on create; frontend has no collection detail/update or saved-item update support.

---

## 5. TypeScript Errors

### Frontend (`apps/web`: `pnpm run type-check` → `tsc --noEmit`)
**Exit code 2 — 56 errors.** Breakdown by file (all codes `TSxxxx`):

| File | Errors | Codes |
|------|--------|-------|
| `src/pages/SavedItemsPage.tsx` | 25 | TS2339 ×15 (shadowed `collections` array `.list/.get/.create/.delete`; `e.target.elements` ×10), TS6133 ×4 (`collections`, `navigate`, `user`, `handleDeleteSavedItem`), TS2552 ×2 (`loadSavedItems`) |
| `src/pages/CollectionsPage.tsx` | 17 | TS2339 ×8 (`.list/.create/.delete` on `any[]`; `e.target.elements` ×5), TS6133 ×3 (`collections`, `user`, `handleDeleteCollection`), TS2552 ×2 (`loadCollections`), TS2779 ×4 (assignment to optional property access) |
| `src/components/Dashboard.tsx` | 13 | TS6133 ×8 (`collections` import, `user`, `isLoading`, `logout`, `refreshSession`, `handleCreateCollection`, `handleDeleteCollection`), TS2339 ×3 (`.list/.create/.delete` on `any[]`), TS2552 ×2 (`loadCollections`) |
| `src/pages/SettingsPage.tsx` | 3 | TS2304 ×1 (`Cannot find name 'useAuth'`), TS6133 ×2 (`useAuthValue`, `user`) |
| `src/hooks/useAuth_fixed.ts` | 3 | TS2307 ×1 (`Cannot find module '@monorepo/api/src/modules/auth/auth.validation'`), TS6133 ×2 (`useNavigate`, `useToast`) |

Note: `tsconfig.json` turns unused locals/parameters into **hard errors**, so cosmetic leftovers alone fail the build.

### Backend (`apps/api`: `pnpm run type-check` → `tsc --noEmit`)
**Exit code 0 — clean, 0 errors.** (Re-run twice.)

---

## 6. Test Results

| Target | Command | Result |
|--------|---------|--------|
| Backend (run 1) | `apps/api` → `pnpm run test` (`vitest run`) | **Exit 1.** `Test Files 1 failed \| 10 passed (11)`, `Tests 80 passed \| 10 skipped (90)`, duration 95.84s. Failure: `FAIL src/database/__tests__/SavedItem.test.ts > SavedItem Model` — `Error: Instance failed to start within 10000ms` (mongodb-memory-server startup timeout in the shared setup file). All 10 skipped tests were the `SavedItem.test.ts` suite that never started. |
| Backend (run 2) | `apps/api` → `npx vitest run --reporter=dot` | **Exit 0.** `Test Files 11 passed (11)`, `Tests 90 passed (90)` (0 skipped), duration 61.59s (setup 18.55s). |
| Frontend | — | **Not configured.** No `test` script in `apps/web/package.json`, no vitest/jest config, no test files. |

**Interpretation:** The backend suite passes when the in-memory replica set starts in time; it is **flaky on this Windows machine** because `MongoMemoryReplSet.start()` occasionally exceeds the 10-second `Instance failed to start within 10000ms` limit. This is a startup-timeout flake, not 10 failing assertions.

---

## 7. Build Results

| Target | Command | Result |
|--------|---------|--------|
| Frontend type-check | `apps/web` → `pnpm run type-check` | **FAIL**, exit 2, 56 errors (see §5) |
| Frontend build | `apps/web` → `pnpm run build` (`tsc && vite build`) | **FAIL**, exit 2, stops inside `tsc` with the same 56 errors. `vite build` never executes; no fresh bundle is emitted. The existing `apps/web/dist/` is stale (dated 14-12-2026). |
| Backend type-check | `apps/api` → `pnpm run type-check` | **PASS**, exit 0 |
| Backend tests | `apps/api` → `pnpm run test` | Flaky: run 1 exit 1 (startup timeout), run 2 exit 0 (90/90) |
| Frontend lint | not requested | Not run |

---

## 8. Security Issues

Severity ordered (Critical → Low).

### Critical
1. **Collections and saved-items APIs have no authentication or authorization.** Neither `app.ts` nor the routers attach any auth middleware; no middleware in the codebase populates `req.user`. Yet controllers read `(req as any).user?.id`, which is always `undefined`.
   - **Create** (`POST /collections`, `POST /saved-items`) passes `userId: undefined` into a model where `userId` is `required` → every create fails validation (surfaced as 500).
   - **List / read / update / delete filters lose `userId`.** Mongoose strips `undefined` values from query filters (verified with a runtime probe: `find({ userId: undefined })` serializes to `{}`, `findOneAndUpdate({ _id, userId: undefined }, …)` serializes to `{ _id }`). Consequences: `GET /api/v1/collections` returns **every user's collections**; `GET/PATCH/DELETE /api/v1/collections/:id` and all `/api/v1/saved-items/:id` operations act on **any user's document by id** (IDOR); `GET /api/v1/saved-items/collection/:collectionId` returns items for **any collection id** regardless of owner. This is unauthenticated cross-tenant data disclosure and tampering.
2. **Saved-item updates are unvalidated (mass assignment).** `updateSavedItem` passes `{ ...req.body, updatedAt }` directly to `findOneAndUpdate`. Combined with issue 1, an unauthenticated caller can overwrite any field of any saved item, including `userId` (reassigning ownership) or arbitrary metadata.

### High
3. **No CSRF protection on collections / saved-items mutations.** Routes are called in a cookie-bearing context (`withCredentials: true`, `refreshToken` cookie, `csrfToken` cookie) yet only `originMiddleware` is applied, and that middleware skips validation whenever the `Origin` header is absent.
4. **Frontend cannot satisfy CSRF or Bearer requirements.** No `X-CSRF-Token` header is ever sent (`/auth/refresh`, `/auth/logout` → 403), and no `Authorization: Bearer` header is ever sent (`/auth/me`, `/auth/logout-all` → 401). Session refresh and logout-all are non-functional by construction; `accessToken` is memory-only and never attached.
5. **CORS blocks PATCH and DELETE.** `methods: ["GET","POST","OPTIONS"]` prevents browser update/delete of collections and saved items. `corsOrigins` defaults to `[]`, so a missing `CORS_ORIGINS` env silently breaks the configured frontend origin.

### Medium
6. **Central error handler leaks nothing but masks everything as 500.** `app.ts` returns `500 Internal Server Error` for auth errors (401/403/409 -> 500) and Zod validation failures, breaking client error handling and obscuring security events. The real `errorHandler` middleware is unused.
7. **Auth tokens / session state in browser storage.** Zustand `persist` writes the `user` object (name, email) and `isAuthenticated: true` to `localStorage` under `collectra-auth`. Access token stays in memory only (so it is lost on reload and never sent). Stale `isAuthenticated: true` from storage is trusted for initial UI state before the server validates anything.
8. **Client-side auth-state trust.** `App.tsx` derives route protection from the non-reactive, localStorage-hydrated `isAuthenticated` flag; it is UI-only anyway since backend routes are unprotected (issue 1 makes this moot until fixed).

### Low / Hygiene
9. `apps/web/errors.txt` (0 bytes) committed to the repository.
10. `originMiddleware` permits requests without an `Origin` header (non-browser clients); acceptable for API tooling but weakens CSRF defense-in-depth.
11. `refreshToken` cookie `sameSite` defaults to `strict`; with API on `localhost:3000` and web on `localhost:5173` this is same-site (ports ignored), so it works locally, but splitting hosts across sites would break it silently.

---

## 9. MongoMemoryReplSet / Transaction Setup

**File:** `apps/api/src/database/__tests__/setup.ts` (configured as Vitest `setupFiles` in `apps/api/vitest.config.ts`; `environment: "node"`, `globals: true`).

- Instantiation: `mongoReplSet = new MongoMemoryReplSet(); await mongoReplSet.start();` — **no options passed** (no `instanceOpts`, no `replSet` override, no `storageEngine` override).
- URI: `const uri = mongoReplSet.getUri();` then `mongoose.connect(uri, { autoIndex: false, serverSelectionTimeoutMS: 5000, socketTimeoutMS: 45000, family: 4 })`.
- Library defaults (inspected in `node_modules/.pnpm/mongodb-memory-server-core@…/lib/MongoMemoryReplSet.js`): `name: 'testset'`, `count: 1`; `getUri()` returns `mongodb://127.0.0.1:<port>/?replicaSet=testset`.
- **Runtime log during tests:** `[Database] Connecting to mongodb://127.0.0.1:55645/?replicaSet=testset`.

**Conclusion:** Tests run against a **real, single-node replica set** started by `MongoMemoryReplSet` (replica set name `testset`, initiated by the library so transactions are supported). It is **not** a standalone `MongoMemoryServer`. Do not describe it as standalone, and do not claim multi-node redundancy — it is one mongod running in replica-set mode. The observed flake is the 10s startup timeout (`Instance failed to start within 10000ms`), not a missing replica set.

**Transaction usage:** `apps/api/src/modules/auth/refresh-token.service.ts` lines 87–91 use `mongoose.startSession()` + `session.withTransaction(...)`, exercised by `refresh-token.test.ts`. Those transaction tests pass when the replica set starts in time, which further confirms transaction capability is present.


---

## 10. Missing Frontend Features (summary)

Elements that are absent, stubbed, or wired to code that does not exist. Each item is backed by the evidence in §3–§5.

### Authentication / session
- **`src/hooks/useAuth.ts` does not exist.** The only auth hook is `useAuth_fixed.ts`; nothing re-exports or renames it. `SettingsPage.tsx` imports `useAuth` from a path that does not resolve.
- **No request interceptor.** `apiClient.ts` never attaches `Authorization: Bearer <accessToken>`, and never copies the `csrfToken` cookie into `X-CSRF-Token`. Every protected endpoint (collections, saved items, `/auth/me`, `/auth/logout-all`) and every CSRF-protected endpoint (`/auth/refresh`, `/auth/logout`) will therefore reject browser calls with 401/403.
- **No response interceptor / refresh-and-retry.** A 401 never triggers `auth.refresh()`; expired access tokens simply fail.
- **Double API prefix.** `baseURL` is `http://localhost:3000/api/v1` while every method path also starts with `/api/v1/...`, producing `/api/v1/api/v1/...` (404 from Express).
- **Missing client methods:** `auth.logoutAll`, `collections.get`, `collections.update`. `SettingsPage` "Log out everywhere" is wired to a nonexistent function; there is no UI path to edit a collection.
- **Wrong saved-items list URL:** `savedItems.list` targets a route that does not exist; the backend offers `/saved-items/collection/:collectionId`, and no list-all route.
- **Refresh contract mismatch:** `useAuth_fixed.ts` expects `{ accessToken, user }` from `POST /auth/refresh`; backend returns `{ accessToken }` only. On refresh `user` becomes `undefined` and the session cannot be restored after reload.
- **Non-reactive auth value:** `useAuthValue` returns a plain snapshot rather than a selector/subscription, so components do not re-render on login/logout and persisted `isAuthenticated` is trusted blindly.
- **Logout-all, token persistence and silent refresh** are not implemented end-to-end anywhere in the frontend.

### Routing / shell
- **`/collections/:id` and `/collections/create` routes are missing** although `CollectionsPage` and `Dashboard` link to them (dead links).
- `<Router>` is rendered inside `App.tsx`, but hooks that need router context run before/outside it, and `main.tsx` mounts `<App />` bare; combined with a duplicated CSS import and an unguarded mount effect, the app cannot render reliably.
- No redirect of unauthenticated users from `/` to `/login` that avoids a refresh loop.

### Pages / CRUD UI
- **Dashboard:** `collections` import shadows state, `loadCollections` is out of scope, create-collection form and delete button are not wired, and unused `user` / `isLoading` / `logout` / `refreshSession` remain.
- **CollectionsPage:** same shadowing and out-of-scope loader; `e.target.elements` mis-typed (17 TS errors); delete handler never attached to a button; `collection.collectionIds?.length` reads a field the backend model does not have; response envelope not unwrapped (`response.data.data`).
- **SavedItemsPage:** entirely bound to the `collections` API instead of `savedItems`; the saved-items list is never fetched or rendered; no delete button bound; no `captureMethod` or `collectionIds` sent on create (so backend validation fails); `loadSavedItems` undefined; no empty "no collections" state; 25 TS errors.
- **Collections edit / delete, saved-item edit / update** have no working UI path.
- **LoginPage / RegisterPage:** ignore the `{ success, error }` result of `login`/`register`, so failures show no message and navigation can occur on failure; use raw `<a href>` instead of `<Link>`; post-registration navigation differs from post-login.
- **SettingsPage:** imports a non-existent `useAuth`, calls a non-existent `logoutAll`, never checks `result.success`.
- **No toast renderer.** `useToast` stores messages but no component renders them anywhere.

### Tooling / config
- **No frontend test script, config, or test files** (`apps/web/package.json` has `dev`, `build`, `lint`, `type-check`, `preview`, `clean` only; no vitest/jest config or `*.test.*`).
- **`.env.example` sits in `apps/web/src/`** rather than `apps/web/`, so Vite does not load it from the package root.
- **Type-check and build both fail** (`tsc --noEmit` exit 2, 56 errors; `pnpm run build` exit 2 at the `tsc` step), so no current bundle can be produced.
- Stale `apps/web/dist/` from 14-12-2026 and a 0-byte tracked `apps/web/errors.txt` are leftover artifacts that should not be part of the tree.

---

## 11. Exact Next Steps (in order)

Read-only audit: nothing below has been applied. Do them in this order — backend security/contract fixes first, then frontend, then tests. Commit nothing until the user approves.

### A. Backend — auth, ownership and contracts

1. **Add authentication middleware and apply it.** Create `apps/api/src/middleware/auth.middleware.ts` that reads `Authorization: Bearer <token>`, calls `verifyAccessToken`, and sets `req.user = { id }` (fail closed with 401 `UNAUTHENTICATED`). Mount it on `collectionsRouter` and `savedItemsRouter` (all routes) and add a `req.user` type declaration so `(req as any).user` is no longer needed.
2. **Make controllers fail closed.** In `collections.controller.ts` and `saved-items.controller.ts`, read `req.user.id` and return 401 if missing. Never pass `undefined` into a Mongoose filter: `find({ userId: undefined })` serialises to `{}` and returns every user's documents, and `findOneAndUpdate({ _id, userId: undefined })` is an IDOR. Verify `{ _id, userId: req.user.id }` is used on every read/update/delete.
3. **Validate `PATCH /saved-items/:id`.** `updateSavedItem` currently spreads raw `req.body` into `findOneAndUpdate` (mass assignment, e.g. `userId`, `_id`, `createdAt`). Add `updateSavedItemSchema = createSavedItemSchema.partial().omit({ userId: true })` (or explicit allow-list) and parse with Zod.
4. **Fix create/attach contracts.** Either add `collectionIds: z.array(objectIdSchema).optional()` to `createSavedItemSchema`, or add a dedicated `POST /saved-items/:id/collections` attach endpoint. Align with what `SavedItemsPage` will send.
5. **Resolve list-all saved items.** Add `GET /api/v1/saved-items` (paginated, scoped to `req.user.id`) or remove the frontend call to a non-existent list-all route. Pick one and document it.
6. **CSRF / origin policy.** Either apply `csrfMiddleware` to all state-changing cookie-auth routes and have the frontend send `X-CSRF-Token`, or enforce Bearer-only auth for collections and saved items (no cookies) and document that CSRF does not apply to them. Also decide whether `POST /auth/logout-all` needs CSRF (it is Bearer-only today).
7. **CORS.** `app.ts` allows `methods: ["GET","POST","OPTIONS"]`, which blocks `PATCH` and `DELETE` used by collections and saved items. Add `"PATCH"` and `"DELETE"`. Ensure `CORS_ORIGINS` has a sane default or an asserted value in non-test env; keep `credentials: true` and `allowedHeaders` including `Content-Type`, `Authorization`, `X-CSRF-Token`.
8. **Error handling.** Replace the inline handler in `app.ts` that always returns `500 { error: "Internal Server Error" }` with the existing but unused `src/middleware/errorHandler.ts`, and map `ZodError` to `400`, `401`/`403` from `createAuthError` to their status, and `not found` paths to `404` instead of `500`.
9. **Refresh contract.** Make `POST /auth/refresh` return `{ accessToken, user }` (or have the frontend call `GET /auth/me` after refresh). Currently backend returns `{ accessToken }` only, which breaks session restore.
10. **Delete `apps/web/errors.txt`** (0-byte, committed in `f19e25c`); it is not a source file.

### B. Frontend — make it compile, then make it work

11. **Shared Zod schemas.** Frontend imports `@monorepo/api/src/modules/auth/auth.validation` (unresolved `TS2307`). Move `loginSchema` / `registerSchema` into `packages/validation` (or `packages/api-contracts`), export them, add the workspace dependency to `apps/web/package.json` (plus `zod` if imported directly), and update the import. Alternatively drop client-side Zod parsing entirely.
12. **Single hook name.** Rename `useAuth_fixed.ts` → `useAuth.ts` and update imports (or re-export), so `SettingsPage`'s `useAuth` resolves. Remove unused `useNavigate` / `useToast` imports.
13. **One API prefix.** Set `baseURL` to `import.meta.env.VITE_API_URL` (`http://localhost:3000/api/v1`) and use paths like `/auth/login`, `/collections`; or keep `baseURL` as origin and paths as `/api/v1/...`. Do not do both.
14. **Add interceptors.** Request interceptor attaches `Authorization: Bearer <accessToken>` when present and `X-CSRF-Token` read from the non-HttpOnly `csrfToken` cookie. Response interceptor: on 401, attempt one `POST /auth/refresh` (credentials included, CSRF header set from cookie), store new token, retry original request once; otherwise clear auth and redirect to `/login`.
15. **Complete the API client.** Add `auth.logoutAll`, `collections.get`, `collections.update`; fix `savedItems.list` to `/saved-items/collection/:collectionId` (or the new list-all route). Unwrap `{ data, message }` envelopes consistently (return `response.data.data`) or do it once at the call site — not both.
16. **Make auth reactive.** Replace `useAuthValue`'s plain snapshot with Zustand selectors (or `useSyncExternalStore`), expose `logoutAll`, persist tokens deliberately (memory + refresh cookie is safest), and never trust a persisted `isAuthenticated` flag without a validated token / `GET /auth/me`.
17. **Router and shell.** Render `<BrowserRouter>` in `main.tsx` wrapping `<App />` (or move hooks below the router), remove the duplicate CSS import, fix the mount refresh effect so it does not loop, redirect unauthenticated `/` to `/login`, and either add `/collections/:id` and `/collections/create` routes or remove the links that point to them.
18. **Fix state shadowing and loaders.** In `Dashboard.tsx`, `CollectionsPage.tsx`, `SavedItemsPage.tsx`: import the API as `collectionsApi` (or rename state to `collectionsList`); hoist `loadCollections` / `loadSavedItems` above the `useEffect` that calls them and wrap in `useCallback`; remove dead handlers or attach them to buttons; delete unused `user`, `isLoading`, `logout`, `refreshSession` bindings.
19. **Wire each page.**
    - *Dashboard:* connect the create form and delete button; use the returned id; navigate to the real detail route; render loading/empty/error states.
    - *CollectionsPage:* type handlers as `React.FormEvent<HTMLFormElement>` and read fields from `e.currentTarget.elements` (fixes the `EventTarget` and `elements` TS errors); reset form with non-optional values (fixes `TS2779`); add or remove the delete handler with a real button; drop `collection.collectionIds?.length` and use an actual count returned by the API.
    - *SavedItemsPage:* import `savedItems`, call `savedItems.list(selectedCollection)`, `savedItems.create`, `savedItems.delete`, `savedItems.get`; include `captureMethod` and `collectionIds` in create payloads; render the saved-items list with delete buttons; handle the "no collections yet" state; type the form event; re-format the minified JSX.
    - *SettingsPage:* import the renamed `useAuth`; implement `logoutAll` end-to-end (client call + backend route exists); check `result.success` before showing success toast.
    - *LoginPage / RegisterPage:* check `result.success` before `navigate`/toast; show `result.error` on failure; replace `<a href>` with `<Link>`; align post-registration navigation.
    - *Toasts:* add a single `<Toaster />` renderer (subscribed to the toast store) mounted once in `App` or `main.tsx`; it does not exist today.
20. **Workspace hygiene.** Remove `zustand` from the root `package.json` `dependencies` (it belongs to `apps/web`); move `apps/web/src/.env.example` to `apps/web/.env.example`; delete the stale `apps/web/dist/`; ensure `apps/web/errors.txt` is gone and gitignored is not needed once deleted.
21. **Green build gate.** Run `pnpm --filter web run type-check` and `pnpm --filter web run build` until both exit 0 (currently 56 TS errors / exit 2). Then smoke-test in a browser: register → login → dashboard → create/list/delete collection → create/list/delete saved item → hard refresh (session restore) → logout → logout-all, watching Network for correct URLs, `Authorization`, `X-CSRF-Token`, and no CORS preflight failures on `PATCH`/`DELETE`.

### C. Tests and stabilization

22. **Stabilise the Mongo replica-set startup.** The `SavedItem.test.ts` failure was `Instance failed to start within 10000ms` (first cold run), not a logic failure; a second run passed 90/90. In `apps/api/src/database/__tests__/setup.ts`: raise the `MongoMemoryReplSet` start timeout (e.g. `await replSet.start({ timeout: 120_000 })` or `binary: { version }` pinned), start once per worker lazily, and/or retry startup. Keep it a replica set (transactions depend on it).
23. **Re-run the backend suite** after 1–10 to confirm `11/11` files and `90/90` tests (or the new total) pass and that no transaction test regressed; re-run `pnpm --filter api run type-check`.
24. **Frontend tests.** None exist. Add `vitest` + `@testing-library/react` + `jsdom`, a `test` script and config in `apps/web`, and a few focused tests for the auth client (header/CSRF attachment, 401 refresh retry), the login page (error path) and the collections/saved-items pages (list + create). Do not claim frontend tests until they exist and run.

**Commit only after explicit user approval.** This audit wrote only `STAGE6_CURRENT_STATUS.md`; no source file, lockfile or commit was touched.
