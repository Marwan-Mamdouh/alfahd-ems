# Test Suite Benchmark & Bottleneck Analysis Report (#238)

> **Parent spec:** [#237 — Fast Git Hooks (lint-staged + scoped pre-push) and CI Quality Gate Overhaul](https://github.com/Marwan-Mamdouh/alfahd-ems/issues/237)
> **Scope:** Read-only measurement and diagnosis. No tests, configs, lint rules, or production/test code were modified, skipped, or weakened.
> **Baseline commit:** `4d944f6` (`origin/master`)

## Executive Summary

Running all three suites sequentially on the benchmark host takes **851.19s (14m 11s)** total wall-clock time:

| Suite | Wall-Clock | Vitest Duration | Phase Breakdown (Vitest tracked %) | Files (pass / skip / total) | Tests (pass / skip / total) | Primary Bottleneck |
| --- | ---: | ---: | --- | --- | --- | --- |
| **API Unit** (`@alfahd/api test`) | **289.50s** | 287.15s | `tests` 62%, `import` 36%, `transform` 2% | 65 / 5 / 70 | 649 / 66 / 715 | Per-file PGlite cold boot & migration snapshot rebuilds defeated by `isolate: true`, plus `maxWorkers: 2` |
| **API E2E** (`@alfahd/api test:e2e`) | **419.28s** | 415.94s | `tests` 65%, `import` 34%, `transform` 1% | 19 / 1 / 20 | 314 / 2 / 316 | Serial execution (`fileParallelism: false`) + `beforeEach` full `AppModule` compilation & real Argon2 hashing |
| **Web Unit** (`fahd-dashboard test`) | **142.41s** | 139.43s | `environment` 38%, `import` 31%, `tests` 24%, `transform` 6%, `worker` 1% | 102 / 0 / 102 | 719 / 0 / 719 | `jsdom` environment teardown/creation across 62 files + repeated module evaluation under `isolate: true` |
| **Total (sequential)** | **851.19s** | **842.52s** | — | **186 / 6 / 192** | **1,682 / 68 / 1,750** | — |

> **Note on Vitest phase percentages:** Per Vitest 5 docs, percentages are relative to the sum of tracked phases across workers (not wall-clock time). In **API Unit** and **API E2E**, `Sum file wall` from the JSON reporter (`endTime - startTime`) under-reports `beforeAll`/`afterAll` setup time compared to the stdout reporter's file durations — both figures are shown below so the hook/bootstrap overhead is directly visible.

---

## Environment & Reproducible Commands

- **Host OS:** `Windows_NT 10.0.26300 x64`
- **CPU:** `Intel(R) Core(TM) i3-10110U CPU @ 2.10GHz` (4 logical cores)
- **RAM:** `12.7 GB`
- **Node.js:** `v24.24.0`
- **pnpm:** `12.30.1`
- **Vitest:** `5.1.2` (`win32-x64 node-v24.24.0`)
- **Env setup:** Copied tracked `apps/api/.env.example` → `apps/api/.env` and `apps/web/.env.example` → `apps/web/.env.local`; built `@alfahd/types` first (`pnpm --filter @alfahd/types build`). No Docker services were running; opt-in real-service suites skipped cleanly as designed.

All three suites were executed **sequentially** (never concurrently) from the repo root with Vitest's built-in JSON reporter writing outside the working tree:

```powershell
# 1. API unit tests
$sw = [System.Diagnostics.Stopwatch]::StartNew()
pnpm --filter @alfahd/api test -- --reporter=default --reporter=json --outputFile.json="<scratch>/api-unit.json"
$sw.Stop(); Write-Output "EXIT_CODE=$LASTEXITCODE WALL_CLOCK_MS=$($sw.ElapsedMilliseconds)"

# 2. API e2e tests
$sw = [System.Diagnostics.Stopwatch]::StartNew()
pnpm --filter @alfahd/api test:e2e -- --reporter=default --reporter=json --outputFile.json="<scratch>/api-e2e.json"
$sw.Stop(); Write-Output "EXIT_CODE=$LASTEXITCODE WALL_CLOCK_MS=$($sw.ElapsedMilliseconds)"

# 3. Web unit tests
$sw = [System.Diagnostics.Stopwatch]::StartNew()
pnpm --filter fahd-dashboard test -- --reporter=default --reporter=json --outputFile.json="<scratch>/web-unit.json"
$sw.Stop(); Write-Output "EXIT_CODE=$LASTEXITCODE WALL_CLOCK_MS=$($sw.ElapsedMilliseconds)"
```

---

## 1. API Unit Tests (`@alfahd/api test`)

### Recorded Output Summary

```text
 Test Files  65 passed | 5 skipped (70)
      Tests  649 passed | 66 skipped (715)
   Start at  18:08:07
   Duration  287.15s (tests 62%, import 36%, transform 2%)

     Import  222 modules were evaluated 345 times · 196.46s total, 36% of tracked time
             ~20.22s faster with isolate: false — shared modules are evaluated once per worker instead of once per file
EXIT_CODE=0
WALL_CLOCK_MS=289496
```

- **Sum of stdout file durations:** `336.66s` across 65 active files (running with `maxWorkers: 2`).
- **Sum of JSON `endTime - startTime`:** `127.40s` (`109.08s` test assertions + `18.31s` in-suite hook overhead).
- **Implied `beforeAll`/`afterAll`/setup delta:** `~209.3s` cumulative across workers (`336.66s - 127.40s`).
- **Active file distribution (JSON `endTime - startTime`):** median `157ms`, p90 `6,038ms`, max `21,737ms`.
- **Skipped opt-in real-service files (5 files, 66 tests):**
  - `apps/api/test/inventory-classification.pg.spec.ts` (55)
  - `apps/api/test/ip-import.redis.pg.spec.ts` (5)
  - `apps/api/test/allocate-ip.pg.spec.ts` (3)
  - `apps/api/test/full-stack-acceptance.pg.spec.ts` (2)
  - `apps/api/test/tickets-numbering.pg.spec.ts` (1)

### Slowest Files (by stdout wall time vs JSON test time)

| Stdout File Time | JSON File Time | JSON Tests Sum | Tests | File |
| ---: | ---: | ---: | ---: | --- |
| `29,493ms` | `9,059ms` | `9,056ms` | 28 | `apps/api/src/modules/inventory/inventory.service.spec.ts` |
| `28,559ms` | `7,596ms` | `7,573ms` | 20 | `apps/api/src/modules/routers/routers.service.spec.ts` |
| `28,477ms` | `6,038ms` | `5,994ms` | 12 | `apps/api/src/modules/dispatch/dispatch.service.spec.ts` |
| `25,122ms` | `7,043ms` | `7,033ms` | 10 | `apps/api/src/modules/inventory/inventory.pglite.spec.ts` |
| `21,740ms` | `21,737ms` | `21,736ms` | 4 | `apps/api/src/database/scripts/audit-m4a-customers.spec.ts` |
| `19,165ms` | `19,142ms` | `1,318ms` | 17 | `apps/api/src/database/schema/schema.spec.ts` |
| `15,514ms` | —† | —† | 5 | `apps/api/src/modules/ip-management/ip-import.pglite.spec.ts` |
| `14,989ms` | `3,607ms` | `3,605ms` | 13 | `apps/api/src/modules/ip-management/ip.pglite.spec.ts` |
| `14,934ms` | `14,592ms` | `14,564ms` | 26 | `apps/api/src/auth/auth.service.spec.ts` |
| `14,335ms` | `5,422ms` | `5,414ms` | 23 | `apps/api/src/modules/tickets/tickets.service.spec.ts` |

> † `—` indicates the file fell outside the top-12 JSON assertion-time slice recorded in the summary script.

### Slowest Individual Tests

| Duration | File | Test |
| ---: | --- | --- |
| `9,692ms` | `apps/api/src/database/scripts/audit-m4a-customers.spec.ts` | `CLI prefers MIGRATION_DATABASE_URL, fails cleanly when unset, and handles NODE_ENV=production without dotenv` |
| `6,987ms` | `apps/api/src/database/scripts/audit-m4a-customers.spec.ts` | `detects orphan FKs and null-GPS ACTIVE customers without mutating rows, then passes after remediation` |
| `5,038ms` | `apps/api/src/database/scripts/audit-m4a-customers.spec.ts` | `detects duplicate non-null national_id values, ignores NULLs, and redacts raw national_id` |
| `3,518ms` | `apps/api/src/auth/auth.service.spec.ts` | `rejects and revokes a login racing deactivation` |
| `2,364ms` | `apps/api/src/modules/products/products.service.spec.ts` | `remove soft-deactivates product when no active stock or active routers exist` |
| `2,346ms` | `apps/api/src/auth/auth.service.spec.ts` | `runs the same single hash verify against a dummy hash when the user does not exist` |

### Diagnosed Structural Bottlenecks (API Unit)

1. **Module-scoped PGlite snapshot cache is defeated by Vitest worker isolation (`apps/api/test/helpers/pglite-db.ts`):**
   - `templateSnapshotPromise` is cached in module scope inside `pglite-db.ts`. Because `apps/api/vitest.config.ts` uses Vitest's default `isolate: true`, every test file gets a fresh module registry and rebuilds the entire snapshot from scratch: `PGlite.create()` → Drizzle `migrate()` → `client.dumpDataDir('none')` → `PGlite.create({ loadDataDir })`.
   - Across `32` API files referencing `createPgliteTestDb`/`PGlite.create` (1 helper, 1 manual replay spec, 18 unit specs, and 12 e2e specs — **30** specs hitting `templateSnapshotPromise`), this explains why `inventory.service.spec.ts` spends `~20.4s` outside assertions, `dispatch.service.spec.ts` `~22.4s`, `routers.service.spec.ts` `~21.0s`, and `schema.spec.ts` `17.8s` in hook overhead for only `1.3s` of assertions.
2. **Manual per-test PGlite + raw SQL migration replay (`apps/api/src/database/scripts/audit-m4a-customers.spec.ts`):**
   - Bypasses `createPgliteTestDb()` entirely and creates a brand-new `PGlite.create()`, replaying 13 SQL migration files statement-by-statement (`PRE_M4A_MIGRATION_TAGS`) **per test case** (`9.69s`, `6.99s`, `5.04s` — `21.74s` total for 4 tests).
3. **Real Argon2 hashing/verification in unit tests (`apps/api/src/auth/auth.service.spec.ts`, `src/database/schema/mappers.spec.ts`):**
   - Default `ARGON2_OPTIONS` runs ~250–500ms+ per hash/verify on this 4-core laptop CPU, making `auth.service.spec.ts` take `14.93s` and `mappers.spec.ts` `2.60s`.
4. **Module re-evaluation (`import` = 36% / 196.46s) & `maxWorkers: 2` (`apps/api/vitest.config.ts`):**
   - Vitest reports `222` modules evaluated `345` times (`~20.22s` recoverable with `isolate: false`), and `apps/api/vitest.config.ts` caps `maxWorkers: 2` (half of the available 4 logical cores on this host).

---

## 2. API E2E Tests (`@alfahd/api test:e2e`)

### Recorded Output Summary

```text
 Test Files  19 passed | 1 skipped (20)
      Tests  314 passed | 2 skipped (316)
   Start at  18:13:05
   Duration  415.94s (tests 65%, import 34%, transform 1%)

     Import  234 modules were evaluated 398 times · 137.51s total, 34% of tracked time
             ~56.66s faster with isolate: false — shared modules are evaluated once per worker instead of once per file
EXIT_CODE=0
WALL_CLOCK_MS=419284
```

- **Sum of stdout file durations:** `265.96s` across 19 active files (all executed strictly serially).
- **Sum of JSON `endTime - startTime`:** `138.51s` (`138.43s` test assertions).
- **Implied `beforeAll`/`afterAll`/setup delta:** `~127.45s` (`265.96s - 138.51s`).
- **Module import/evaluation time:** `137.51s` (34% of tracked time; `234` modules evaluated `398` times).
- **Active file distribution (JSON `endTime - startTime`):** median `1,990ms`, p90 `28,737ms`, max `50,796ms`.
- **Skipped opt-in real-service file (1 file, 2 tests):**
  - `apps/api/test/employee-status-real.e2e-spec.ts` (2)

### Slowest Files (by stdout wall time vs JSON test time)

| Stdout File Time | JSON File Time | Tests | File |
| ---: | ---: | ---: | --- |
| `50,805ms` | `50,796ms` | 25 | `apps/api/test/users.e2e-spec.ts` |
| `29,065ms` | `28,737ms` | 48 | `apps/api/test/m2a-hr-attendance.e2e-spec.ts` |
| `25,700ms` | `25,137ms` | 26 | `apps/api/test/auth.e2e-spec.ts` |
| `25,239ms` | `6,659ms` | 15 | `apps/api/test/tracking-gateway.e2e-spec.ts` |
| `23,220ms` | `3,451ms` | 25 | `apps/api/test/warehouses.e2e-spec.ts` |
| `21,698ms` | `2,417ms` | 25 | `apps/api/test/inventory.e2e-spec.ts` |
| `13,331ms` | `4,714ms` | 10 | `apps/api/test/tickets.e2e-spec.ts` |
| `10,436ms` | —† | 36 | `apps/api/test/ip.e2e-spec.ts` |
| `9,603ms` | —† | 7 | `apps/api/test/intraday-dispatch.e2e-spec.ts` |
| `9,453ms` | `2,415ms` | 11 | `apps/api/test/customers.e2e-spec.ts` |

> † `—` indicates the file fell outside the top-12 JSON assertion-time slice recorded in the summary script.

### Slowest Individual Tests

| Duration | File | Test |
| ---: | --- | --- |
| `16,277ms` | `apps/api/test/auth.e2e-spec.ts` | `limits failed credentials, does not extend blocked retries, and recovers` |
| `10,371ms` | `apps/api/test/users.e2e-spec.ts` | `PATCH /auth/change-password works for all four roles and returns { data: { ok: true } }` |
| `5,049ms` | `apps/api/test/users.e2e-spec.ts` | `PATCH /auth/change-password invalidates all other sessions on success and applies the new password` |
| `2,837ms` | `apps/api/test/users.e2e-spec.ts` | `POST /users rejects an unknown role` |
| `2,773ms` | `apps/api/test/auth.e2e-spec.ts` | `does not rate-limit repeated successful logins` |
| `2,571ms` | `apps/api/test/users.e2e-spec.ts` | `PATCH /auth/change-password validates password length (rejects short new password with 400)` |

### Diagnosed Structural Bottlenecks (API E2E)

1. **Strictly serial file execution (`apps/api/vitest.config.e2e.ts`):**
   - `fileParallelism: false` and `sequence: { concurrent: false }` force all 19 active files to execute one after another on a single worker, even though each file uses its own isolated stubs/PGlite DB and needs no shared external state.
2. **Repeated `AppModule` compilation and `argon2.hash` inside `beforeEach`:**
   - `apps/api/test/users.e2e-spec.ts` (**50.81s** — 19.1% of all e2e stdout time!) calls `argon2.hash(PASSWORD, ARGON2_OPTIONS)` (`line 108`) AND compiles the full `AppModule` (`line 330`) inside `beforeEach` (`line 107`) — repeated 25 times in a single file — plus an extra `argon2.hash` inside a test (`line 579`), and logs in via real `/auth/login` to mint JWTs.
   - `apps/api/test/m2a-hr-attendance.e2e-spec.ts` (**29.07s**) compiles the full `AppModule` (`line 445`) inside `beforeEach` (`line 105`) 48 times.
   - `apps/api/test/auth.e2e-spec.ts` (**25.70s**) compiles the full `AppModule` (`line 298`) inside `beforeEach` (`line 120`) 26 times.
3. **Real Argon2 rate-limit loop (`apps/api/test/auth.e2e-spec.ts`):**
   - `limits failed credentials, does not extend blocked retries, and recovers` runs **60 sequential failed `POST /auth/login` requests** plus 1 successful login, each executing full `ARGON2_OPTIONS` verification — **16.28s in a single test**.
4. **Full `AppModule` import & cold PGlite bootstrap across 19 isolated files:**
   - `import` phase consumes `137.51s` (34% of tracked time; Vitest estimates `~56.66s` faster with `isolate: false`).
   - Files like `warehouses.e2e-spec.ts` (`23.22s` stdout vs `3.45s` tests), `inventory.e2e-spec.ts` (`21.70s` vs `2.42s`), and `tracking-gateway.e2e-spec.ts` (`25.24s` vs `6.66s`) spend 74%–89% of their wall time in `beforeAll`/`afterAll` PGlite + `AppModule` startup.
5. **Minor side finding — unhandled `ioredis` error spam during `openapi-generator.e2e-spec.ts`:**
   - Real `ioredis` attempts to handshake without a stubbed client and emits repeated `Stream isn't writeable and enableOfflineQueue options is false` stderr traces (does not fail tests, but adds noise).

---

## 3. Web Unit Tests (`fahd-dashboard test`)

### Recorded Output Summary

```text
 Test Files  102 passed (102)
      Tests  719 passed (719)
   Start at  18:20:09
   Duration  139.43s (environment 38%, import 31%, tests 24%, transform 6%, worker 1%)

     Import  315 modules were evaluated 703 times · 107.07s total, 31% of tracked time
             ~9.39s faster with isolate: false — shared modules are evaluated once per worker instead of once per file
EXIT_CODE=0
WALL_CLOCK_MS=142405
```

- **Sum of JSON `endTime - startTime`:** `84.50s` (`84.41s` test assertions; negligible `0.09s` hook overhead).
- **Active file distribution:** median `372ms`, p90 `2,438ms`, max `6,678ms`.
- **Skipped files:** none (all 102 files / 719 tests executed).

### Slowest Files

| File Time | Tests | File |
| ---: | ---: | --- |
| `6,678ms` | 27 | `apps/web/src/components/tickets/__tests__/tickets-ui.spec.tsx` |
| `5,402ms` | 16 | `apps/web/src/components/ip-addresses/__tests__/ip-addresses-container.spec.tsx` |
| `4,129ms` | 12 | `apps/web/src/app/(dashboard)/routers/__tests__/routers-page.spec.tsx` |
| `3,966ms` | 4 | `apps/web/src/components/routers/__tests__/router-triple-audit.spec.tsx` |
| `3,799ms` | 7 | `apps/web/src/components/warehouses/__tests__/warehouse-management.spec.tsx` |
| `2,862ms` | 13 | `apps/web/src/components/attendance/__tests__/attendance-container.spec.tsx` |
| `2,506ms` | 6 | `apps/web/src/components/routers/__tests__/router-detail.spec.tsx` |
| `2,495ms` | 16 | `apps/web/src/components/morning-assignment/__tests__/morning-assignment-board.spec.tsx` |
| `2,479ms` | 18 | `apps/web/src/components/inventory/__tests__/inventory-movement-form.spec.tsx` |
| `2,464ms` | 30 | `apps/web/src/components/employees/__tests__/employees-container.spec.tsx` |

### Slowest Individual Tests

| Duration | File | Test |
| ---: | --- | --- |
| `2,106ms` | `apps/web/src/components/ip-addresses/__tests__/ip-addresses-container.spec.tsx` | `executes reserve, release, archive, unarchive, enforces reserved-before-archive & archived-reserve conflicts, and fetches admin history` |
| `2,047ms` | `apps/web/src/components/routers/__tests__/router-triple-audit.spec.tsx` | `renders three independent audit tabs without network hooks, showing full identifiers and before/after values` |
| `1,593ms` | `apps/web/src/components/routers/__tests__/router-detail.spec.tsx` | `renders four independent dimensions and supplied triple-audit records with zero network hooks` |
| `1,552ms` | `apps/web/src/app/(dashboard)/routers/__tests__/routers-page.spec.tsx` | `wires 409 assign conflict, lifecycle transition, and external repair condition payloads cleanly` |
| `1,470ms` | `apps/web/src/components/tickets/__tests__/tickets-ui.spec.tsx` | `resets pagination to page 1 when date range filters change` |

### Diagnosed Structural Bottlenecks (Web Unit)

1. **`jsdom` environment startup dominates wall time (38% of tracked time):**
   - Although `apps/web/vitest.config.mts` defaults to `environment: "node"`, **62 of 102 test files** opt into `// @vitest-environment jsdom`. Under default `isolate: true`, Vitest constructs and tears down a fresh `jsdom` instance for every single one of those 62 files.
2. **Repeated module evaluation (`import` = 31% / 107.07s):**
   - Vitest evaluated `315` modules `703` times across isolated workers (reporting `~9.39s` saved with `isolate: false`), driven by shared UI/component graphs (`@base-ui/react`, `lucide-react`, `@testing-library/react`, `react-hook-form`, `@tanstack/react-query`).
3. **Heavy multi-interaction component integration tests (`tests` = 24%):**
   - The web suite is well-distributed compared to API (`median 372ms`, max `6.68s`), with the slowest cases running multiple React render + `fireEvent` + `waitFor` cycles inside a single `it(...)` block (e.g., `ip-addresses-container.spec.tsx` testing reserve/release/archive/unarchive/history in one `2.11s` test).
4. **Minor `act(...)` warning noise:**
   - `employees-container.spec.tsx` emits React `act(...)` warnings during photo validation tests.

---

## Cross-Suite Prioritized Optimization Candidates (Out of Scope for #238)

These are documented solely as evidence-backed inputs for future optimization tickets:

1. **Highest ROI — Share PGlite template snapshot across workers (API Unit + API E2E):**
   - Persist/serialize the migrated PGlite data directory once via Vitest `globalSetup` (e.g., temp file or `provide`/`inject` buffer) instead of module-scoped `templateSnapshotPromise` in `apps/api/test/helpers/pglite-db.ts`. Eliminates ~30× repeated `migrate()` + `dumpDataDir()` cold starts.
2. **Highest ROI — Move `AppModule` compilation & `argon2.hash` from `beforeEach` to `beforeAll` (API E2E):**
   - Refactor `users.e2e-spec.ts` (50.8s), `m2a-hr-attendance.e2e-spec.ts` (29.1s), and `auth.e2e-spec.ts` (25.7s) to compile `AppModule` once per file and reset only in-memory stores/Redis stubs in `beforeEach`.
3. **High ROI — Enable parallel execution or test-cost-tuned Argon2 in API E2E:**
   - Re-evaluate `fileParallelism: false` in `apps/api/vitest.config.e2e.ts` (or shard into parallel CI jobs/workers), and consider injecting faster test-only Argon2 parameters in non-hashing tests (keeping real parameters in `mappers.spec.ts` and one login smoke test).
4. **Medium ROI — Vitest `isolate: false` evaluation:**
   - Vitest 5 estimates `~56.66s` saved in API E2E, `~20.22s` in API Unit, and `~9.39s` in Web Unit if shared module graphs are evaluated once per worker. Requires verifying no cross-file global mutation/mock leakage.
5. **Medium ROI — Migrate `apps/web` `jsdom` files or test `happy-dom` (Web Unit):**
   - `environment` is 38% of tracked web test time across 62 `jsdom` files; benchmarking `happy-dom` or isolating pure logic out of `jsdom` files targets the #1 web bottleneck.
6. **Low-hanging cleanup — Replace `vite-tsconfig-paths` plugin with Vitest/Vite native `resolve.tsconfigPaths: true`** (flagged on every API Vitest run).

---

## Verification of Read-Only Scope

- No test files, Vitest configs, ESLint/Prettier configs, `package.json` scripts, or production/test source files were modified, skipped, or weakened.
- This PR adds only `docs/test-suite-benchmark-report.md`.
