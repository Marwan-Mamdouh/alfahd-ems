# Phase 3 Acceptance Evidence (`#160` / `[X1]`)

- **Date:** 2026-12-31
- **Branch:** `ws/ws-p/160-phase-3-acceptance` (rebased onto `origin/master` commit `e2b1945`)
- **Prerequisites merged on `master`:** PR #206 (`#152`), PR #207 (`#156`), PR #167 (`#158`)
- **Environment:** Windows, Node `v24.24.0`, pnpm `12.30.1`, Docker PostgreSQL `16`, Redis `7-alpine`

## OpenAPI Snapshot (`docs/contracts/nest-openapi.snapshot.json`)

Generated directly from Nest Swagger metadata via `pnpm --filter @alfahd/api openapi:generate` (per `#180` / Epic `#176`):

- **Total paths:** `76`
- **Total schemas:** `68`
- **Phase 3 paths included (`23`):**
  - `/customers`, `/customers/{id}`
  - `/tickets`, `/tickets/{id}`, `/tickets/{id}/allocate-ip`, `/tickets/{id}/assign`, `/tickets/{id}/cancel`, `/tickets/{id}/complete`, `/tickets/{id}/photos`, `/tickets/{id}/rating`, `/tickets/{id}/start`, `/tickets/{id}/unassign`
  - `/dispatch/batches`, `/dispatch/batches/morning/run`, `/dispatch/batches/{id}`, `/dispatch/batches/{id}/confirm`, `/dispatch/redistribute/{technicianId}/preview`, `/dispatch/settings/morning-batch`, `/dispatch/suggestions/{id}/decision`
  - `/tracking/live`, `/tracking/tickets/{ticketId}/route`
  - `/notifications/device-tokens`, `/notifications/device-tokens/{deviceId}`
- **Phase 2 OpenAPI snapshot check:** `node --test docs/contracts/phase-2-openapi.test.mjs` — **3/3 passed** (`docs/contracts/phase-2-openapi.json` untouched).
- **OpenAPI generator E2E check:** `pnpm --filter @alfahd/api test:e2e -- test/openapi-generator.e2e-spec.ts` — **2/2 passed**.

## Fresh-DB Docker Migration Replay (`PostgreSQL 16`)

Command: `docker compose down -v && docker compose up -d && pnpm db:setup`

- `drizzle-kit migrate`: applied M1 -> M2a -> M2b -> M3a -> M3b -> M3c cleanly (`25` public tables created).
- `db:seed`: inserted `4` seeded users (`admin@alfahd.local`, `cs@alfahd.local`, `tech@alfahd.local`, `warehouse@alfahd.local`).
- Bare UUID verification via `information_schema.table_constraints` / `key_column_usage`: **`0`** foreign key constraints on `customer_id` columns (`tickets.customer_id`, `router_assignments.customer_id`, `ip_addresses.customer_id` remain bare UUIDs per M4a deferral).

## ESM Runtime Fix Discovered During OpenAPI Generation

When compiling `TicketsModule <-> DispatchModule` with `emitDecoratorMetadata: true` for native Node ESM, eager `design:paramtypes` references to mutually imported classes caused `ReferenceError: Cannot access 'TicketsService' before initialization`.
Fixed by aliasing the constructor parameter types (`type TicketsServiceRef = TicketsService` in `dispatch.service.ts` and `type DispatchServiceRef = DispatchService` in `tickets.service.ts`, both placed after all imports) while preserving lazy `@Inject(forwardRef(() => ...))` tokens on both sides.

## Full Monorepo Verification Results (AC 3)

| Check | Result |
| :-- | :-- |
| `pnpm --filter @alfahd/types build` | Passed |
| `pnpm typecheck` (`apps/api` + `apps/web`) | Passed (`tsc --noEmit`) |
| `pnpm lint` (`apps/api` + `apps/web`) | Passed |
| `pnpm --filter @alfahd/api exec nest build` (`tsc`) | Passed (local host Windows Application Control blocked `swc.win32-x64-msvc.node` for `nest build -b swc`; Linux CI verifies `nest build -b swc`) |
| `pnpm --filter fahd-dashboard build` | Passed (`25/25` routes, Next.js `16.5.3` Turbopack) |
| `node --test docs/contracts/phase-2-openapi.test.mjs` | Passed (`3/3`) |
| `pnpm --filter @alfahd/api test` | Passed (`63` passed, `5` skipped / `68` files; `633` passed, `66` skipped / `699` tests) |
| `pnpm --filter @alfahd/api test:e2e` | Passed (`17/18` active files passed on initial parallel run, `305/306` tests; `test/auth.e2e-spec.ts` timed out once under parallel contention and passed `26/26` on immediate solo rerun; `1` real-service file / `2` tests skipped) |
| `pnpm --filter fahd-dashboard test` | Passed (`98/98` files, `680/680` tests) |

## Live 4-Scenario Cross-Module Smoke Verification (AC 4)

Executed against live Docker PostgreSQL `16`, Redis `7-alpine`, `@alfahd/api` on `:3000` (`CLOUDINARY_CLOUD_NAME=""` for local `FakeStorageService`, `PUSH_PROVIDER=noop`, `ENABLE_INTRADAY_SUGGESTIONS=true`), and `fahd-dashboard` Next.js `/api` rewrite on `:3001`:

1. **Customer stub & ticket creation:**
   - Created customer stub via `POST /api/customers` -> `201`.
   - Created `TECHNICAL_ISSUE` (outage) ticket `TCK-20261231-0001` without explicit priority -> verified `priority=HIGH`, `status=PENDING`.
   - Created `INSTALLATION` ticket `TCK-20261231-0002` without explicit priority -> verified `priority=MEDIUM`, `status=PENDING`.
2. **Morning batch & CS confirm:**
   - Ran `POST /api/dispatch/batches/morning/run` -> `201`, batch status `DRAFT`, `2` suggestions; monthly installation equity ordering selected `techA` (`0` installs this month) over `techB` (`1` install this month); Redis BullMQ `notifications` push job delta = **`0`** (`ADR 0001`).
   - CS confirmed batch via `POST /api/dispatch/batches/:id/confirm` -> `200`, batch status `COMPLETED`; Redis BullMQ `notifications` queue recorded **`1`** new `BATCH_CONFIRMED` job (`completed: 1`).
3. **Check-in -> Socket.io GPS -> install close -> CS rating:**
   - Technician checked in via `POST /api/attendance/check-in` -> `201`.
   - Socket.io `/tracking` client emitted `location:ping` -> acknowledged (`{"ok":true}`), persisted in PostgreSQL `technician_locations`, and visible on `GET /api/tracking/live` (`online=true`).
   - `POST /api/tickets/:id/start` -> `IN_PROGRESS`.
   - `POST /api/tickets/:id/allocate-ip` -> `200` (idempotent repeat returned same IP; status `RESERVED`).
   - `POST /api/tickets/:id/photos` -> `201` (valid PNG uploaded via `FakeStorageService`).
   - `POST /api/tickets/:id/complete` with technician router -> `COMPLETED`; verified in PostgreSQL: `routers.status = 'INSTALLED_AT_CUSTOMER'`, active `router_assignments` row `holder_type = 'CUSTOMER'` with `customer_id` bound, and `ip_addresses.customer_id` bound.
   - CS submitted `POST /api/tickets/:id/rating` -> `200`, `customerRating=5`.
4. **Technician `ON_LEAVE` bulk redistribution:**
   - Marked `techA` `ON_LEAVE` via `PATCH /api/employees/:id/status` -> `200`; confirmed JWT session was **not** revoked (`GET /api/tickets/:id` returned `200`).
   - With `techB` checked in, `POST /api/dispatch/redistribute/:technicianId/preview` -> `201`, `DRAFT` `REDISTRIBUTION` batch (`1` suggestion).
   - CS confirmed redistribution batch via `POST /api/dispatch/batches/:id/confirm` -> `200`; verified `TCK-20261231-0001` transitioned `IN_PROGRESS -> ASSIGNED` to `techB`, and Redis BullMQ `notifications` queue recorded **`2`** new push jobs (`completed: 3` total).

After the smoke run, both local servers were stopped and Docker Compose PostgreSQL + Redis were reset cleanly via `docker compose down -v && docker compose up -d && pnpm db:setup`.

## Notes

- Local `nest build -b swc` could not run on this Windows machine because Windows Application Control blocked loading `swc.win32-x64-msvc.node` (`ERR_SWC_NATIVE_LOAD`). Local compilation was verified with `nest build` (`tsc`) and `pnpm typecheck`; Linux CI (`API (Typecheck, Lint, Build, Test, E2E)`) verifies `nest build -b swc`.
- No secrets, tokens, or real PII are included in this document.
