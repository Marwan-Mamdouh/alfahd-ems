# Phase 2 Acceptance Evidence (`#89` / X1)

- **Branch:** `feat/89-phase-2-browser-acceptance`
- **Base commit (`master`):** `b581c7a` (`b581c7ae3702fb02a0d1e4952b2f16f84baa93cd` — `fix(web): resolve remaining PR #115 review and spec findings (#85)`)
- **Date:** `2026-12-07`
- **Issue:** `#89` (`[Phase 2][X1] Record cross-module browser acceptance and close Phase 2`, parent epic `#65`)
- **Prerequisites:** All 23 blocking Phase 2 issues (`#66`–`#88`) are closed and merged into `master` (`b581c7a`).

---

## 1. Environment & Approved Staging Waiver

- **Staging Waiver:** Per owner approval recorded on `#89` (`#67` / PR `#100` Phase 2-only staging waiver), formal Phase 2 browser and integration acceptance executed against the local/demo full stack rather than a deployed Railway staging environment. This waiver applies exclusively to Phase 2 and does not waive any test scenarios, later phases, or production readiness gates.
- **Stack Configuration:**
  - **Database:** Docker `postgres:16` (`alfahd_postgres`, `127.0.0.1:5432/alfahd_ems`), schema migrated and seeded (`pnpm db:setup`).
  - **Cache / Queues:** Docker `redis:7-alpine` (`alfahd_redis`, `127.0.0.1:6379`) powering sessions and BullMQ queues (`ip-import`, `attendance-reports`, `router-reports`).
  - **API Server:** Built `@alfahd/api` (`node dist/main.js` on port `3000`) with `REPORT_STORAGE_PROVIDER=local` and an isolated temporary `REPORT_STORAGE_DIR`.
  - **Web Server:** Built Next.js `16.4.6` production server (`pnpm --filter fahd-dashboard start`, port `3001`) with `API_URL=http://127.0.0.1:3000` routing client requests through the real `/api/*` rewrite.
  - **Fixtures:** Disposable synthetic records created at test runtime (`.alfahd.invalid` emails, unique run tags) alongside local-dev seeded fixture accounts. No production secrets, tokens, passwords, or real employee PII appear in code or evidence.

---

## 2. Production Route Promotion, Audit & X1 Fixes

### Route Promotion & Mock Audit
- Promoted `/inventory` ([apps/web/src/app/(dashboard)/inventory/page.tsx](file:///g:/repos/alfahd-ems/apps/web/src/app/(dashboard)/inventory/page.tsx)) and `/routers` ([apps/web/src/app/(dashboard)/routers/page.tsx](file:///g:/repos/alfahd-ems/apps/web/src/app/(dashboard)/routers/page.tsx)) with `RoleGuard`, least-privilege capability checks, and RTL UI.
- Retired preview routes `/inventory-preview` and `/routers-preview` to Next.js server `redirect(...)` pages; cleared remaining `comingSoon: true` flags in [nav-config.ts](file:///g:/repos/alfahd-ems/apps/web/src/components/layout/nav-config.ts).
- Updated [phase-2-route-exposure-matrix.md](file:///g:/repos/alfahd-ems/docs/contracts/phase-2-route-exposure-matrix.md) and checked off Section 5 item 4 in [phase-2-production-rollout-checklist.md](file:///g:/repos/alfahd-ems/docs/decisions/phase-2-production-rollout-checklist.md).
- Audited `apps/web/src` (excluding `*.spec.*`): zero production mock code paths or active `comingSoon` navigation entries remain.

### Defects Found & Resolved During Real-Service Browser Acceptance
1. **PostgreSQL `inet ILIKE` 500 on IPv4 search**
   - **Fix:** Updated [ip.repository.ts](file:///g:/repos/alfahd-ems/apps/api/src/modules/repository/repositories/ip.repository.ts) `findManyWithPagination` to use `sql\`host(${schema.ipAddresses.address}) ilike ${s}\`` alongside `ilike(schema.ipAddresses.notes, s)`.
   - **Regression coverage:** Added real PostgreSQL test `'searches inet IP addresses and notes via host() without PostgreSQL operator errors'` in [inventory-classification.pg.spec.ts](file:///g:/repos/alfahd-ems/apps/api/test/inventory-classification.pg.spec.ts).
2. **Router Onboarding Excluded Newly Created Active Non-Serialized Products**
   - **Fix:** Aligned [routers/page.tsx](file:///g:/repos/alfahd-ems/apps/web/src/app/(dashboard)/routers/page.tsx) and [router-form.tsx](file:///g:/repos/alfahd-ems/apps/web/src/components/routers/router-form.tsx) to allow active products (`isActive`) rather than filtering strictly to `isSerialized`, so first router receipt for a newly registered catalog product works per [serialized-inventory-consistency.md](file:///g:/repos/alfahd-ems/docs/contracts/serialized-inventory-consistency.md).
3. **Employee Edit/Status Modal Overflow**
   - **Fix:** Added `max-h-[90vh] overflow-y-auto` to both `<DialogContent>` instances in [employees-presenter.tsx](file:///g:/repos/alfahd-ems/apps/web/src/components/employees/employees-presenter.tsx) so submit actions remain accessible when the conditional status-reason field opens.

---

## 3. Playwright Cross-Module Browser Acceptance

- **Command:** `pnpm --filter fahd-dashboard test:e2e:browser`
- **Result:** `7 passed (1.7m)` (0 failed, 0 skipped, serial worker against real built API + Next.js `/api/*` rewrite + PostgreSQL 16 + Redis 7)

| Spec | Scope Verified | Outcome |
| --- | --- | --- |
| [01-auth-and-rbac.e2e.ts](file:///g:/repos/alfahd-ems/apps/web/e2e/01-auth-and-rbac.e2e.ts) (`4` tests) | `ADMIN` login, session restore on reload, preview redirects (`/warehouses-preview`, `/inventory-preview`, `/routers-preview`, `/employees-preview`, `/attendance-preview`, `/ip-preview`), session expiry redirect to `/auth/login`; `WAREHOUSE_STAFF`, `CS`, and `TECHNICIAN` role-matrix permissions, read-only vs. mutation UI visibility, zero unexpected `403`s, and forbidden-route denials. | Passed (`4/4`) |
| [02-hr-employees-attendance.e2e.ts](file:///g:/repos/alfahd-ems/apps/web/e2e/02-hr-employees-attendance.e2e.ts) (`1` test) | Disposable warehouse geofence creation, employee create -> edit -> status transition (`ON_LEAVE` verifying blank-reason submission stays blocked and succeeds once filled) -> client-side invalid file rejection & photo submission (`waitForResponse` asserting HTTP response and honest alert on demo storage) -> real seeded `TECHNICIAN` check-in -> `/attendance` history drill-down, admin override with mandatory reason, and authenticated `.xlsx` attendance export verified readable via `exceljs`. | Passed (`1/1`) |
| [03-supply-warehouses-inventory-routers.e2e.ts](file:///g:/repos/alfahd-ems/apps/web/e2e/03-supply-warehouses-inventory-routers.e2e.ts) (`1` test) | Warehouse CRUD/search and UI empty state (`لا توجد مخازن`), product create -> `STOCK_IN`/`OUTBOUND`/`ADJUSTMENT` generic movements with refreshed stock balance (`6`) and movement history, active product router onboarding, assignment/return/repair transitions with all 3 triple-audit tabs (custody/assignment, physical condition & physical location, lifecycle status), refreshed router stock (`1`) + serialized generic-movement block, and authenticated mixed + empty router `.xlsx` downloads verified readable via `exceljs`. | Passed (`1/1`) |
| [04-ipv4-and-csv-import.e2e.ts](file:///g:/repos/alfahd-ems/apps/web/e2e/04-ipv4-and-csv-import.e2e.ts) (`1` test) | IPv4 create & PostgreSQL `host()` search, notes update (`تعديل الملاحظات`), 409 duplicate rejection verified to emit a single `POST` request (no blind mutation retries), reserve/release/archive/unarchive lifecycle + audit history, and 1,005-row CSV bulk import reporting `1000` inserted, `3` skipped, and `2` errors. | Passed (`1/1`) |

---

## 4. Storage Coverage & Limitations

- **Async Excel Report Exports (`REPORT_STORAGE_PROVIDER=local`):** Verified end-to-end across BullMQ workers, `/api/jobs/:id` polling, authenticated `/api/jobs/:id/download` streaming, and `exceljs` workbook parsing for attendance reports as well as mixed and empty router inventory workbooks.
- **Employee Profile Photos (Cloudinary):** Client-side validation (`invalid.txt` alert rejection) and authenticated multipart submission (`avatar.png`) were exercised in Chromium against the API `/api/employees/:id/photo` route; live external Cloudinary credentials were intentionally not configured in the local demo environment (no production credentials stored or exercised).

---

## 5. CI, Unit, E2E & Opt-In Real-Service Suites (Final Run)

All checks below were executed cleanly on the final post-edit workspace state:

| Check | Command | Result |
| --- | --- | --- |
| Shared types build | `pnpm --filter @alfahd/types build` | Passed (exit `0`) |
| Monorepo typecheck | `pnpm typecheck` | Passed (`apps/api` + `apps/web`, exit `0`) |
| Monorepo lint | `pnpm lint` | Passed (`apps/api` ESLint + `apps/web` ESLint; `@alfahd/types` unconfigured, exit `0`) |
| Production build | `$env:API_URL='http://127.0.0.1:3000'; pnpm build` | Passed (`@alfahd/types`, `@alfahd/api` SWC `121` files, `fahd-dashboard` Next.js `16.4.6` `20` routes) |
| Phase 2 OpenAPI snapshot | `node --test docs/contracts/phase-2-openapi.test.mjs` | Passed (`3/3`, `0` failed, `0` skipped) |
| Monorepo unit tests | `pnpm test` | `@alfahd/api`: `39` passed files / `3` skipped opt-in PG+Redis files (`502` passed / `62` skipped of `564`); `fahd-dashboard`: `89` passed files (`591` passed / `0` failed / `0` skipped) |
| API mocked E2E suite | `pnpm --filter @alfahd/api test:e2e` | `10` passed files / `1` skipped opt-in real-service file (`265` passed / `2` skipped of `267`) |
| Real-service PG/Redis integration suites | `INVENTORY_TEST_DATABASE_URL`, `IMPORT_TEST_REDIS_URL`, `ISSUE_41_TEST_DATABASE_URL`, `ISSUE_41_TEST_REDIS_URL` -> `pnpm --filter @alfahd/api test -- test/inventory-classification.pg.spec.ts test/ip-import.redis.pg.spec.ts test/full-stack-acceptance.pg.spec.ts test/issue-41-real.spec.ts` | Passed (`4/4` files, `65/65` tests: `inventory-classification.pg.spec.ts` `55`, `ip-import.redis.pg.spec.ts` `5`, `issue-41-real.spec.ts` `3`, `full-stack-acceptance.pg.spec.ts` `2`) |
| Real-service status E2E | `RUN_REAL_STATUS_TESTS=1 pnpm --filter @alfahd/api test:e2e -- test/employee-status-real.e2e-spec.ts` | Passed (`1/1` file, `2/2` tests) |

---

## 6. Merged-Head Verification Notes (`#51`, `#52`, `#57`, `#41`, `#64`)

- **`#51`, `#52`, `#57` (Transactional inventory/router/custody consistency & serialized warehouse deactivation):** Ancestor commit `3c96fbc` (`fix(warehouses): block deactivation on active custody to close #57`) is verified in `HEAD` history, and behavior passed end-to-end against real PostgreSQL 16 in `test/inventory-classification.pg.spec.ts` (`55/55` passed) as well as API E2E (`routers.e2e-spec.ts` `44/44`, `inventory.e2e-spec.ts` `25/25`, `warehouses.e2e-spec.ts` `25/25`).
- **`#41` (Security & audit hardening):** Verified on the merged head via real PostgreSQL + Redis concurrency tests (`test/issue-41-real.spec.ts` `3/3` passed) alongside `test/users.e2e-spec.ts` (`25/25`) and `test/attendance.e2e-spec.ts`.
- **`#64` (Failed-login-only rate limit):** Ancestor commit `e9c8090` (`fix(auth): rate-limit only failed logins to help stop demo lockouts`) is verified in `HEAD` history, and `test/auth.e2e-spec.ts` (`26/26` passed) exercises repeated successful logins alongside failed-attempt throttling; authentication rate-limit policy was left untouched by `#89`.
