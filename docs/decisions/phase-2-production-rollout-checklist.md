# Phase 2 Production Rollout Checklist & Integration Dispositions (Issue #88 / F7)

**Document Reference:** `docs/decisions/phase-2-production-rollout-checklist.md`  
**Governing Issue:** [#88](https://github.com/Marwan-Mamdouh/alfahd-ems/issues/88) — [Phase 2][F7] Promote production navigation and finish action-level UI permissions  
**Author:** @bahaashahin (Frontend Owner)  
**Audience:** @Marwan-Mamdouh (Project Lead / Handoff Partner), @Hamadaae (Supply Reviewer)  
**Status:** Rollout Decision & Tracking Checklist  

---

## 1. Existing Approved & Active Routes

- [x] `/dashboard` — Dashboard Overview (M1 baseline connected, requires `dashboard.view` [`ADMIN`]).
- [x] `/employees` — Employees Management route (Active on `master` with `EmployeesContainer` / `EmployeesPresenter`, route guard requires `employees.view` [`ADMIN`]; administrative write/status/photo mutations remain independently gated via `employees.manage` / `employees.status` / `employees.photo` [`ADMIN`]).
- [x] `/attendance` — Attendance Tracking route (Active on `master` with `AttendanceContainer` / `AttendancePresenter`, requires `attendance.view` [`ADMIN`]).
- [x] `/auth/login`, `/auth/forgot-password`, `/auth/reset-password` — Public authentication and password reset flows.

---

## 2. Modules Awaiting Unmerged UI / Integration Pull Requests

The following UI and integration deliverables govern pending Phase 2 supply & IPv4 production routes:

- [ ] **PR #108 (Issue #82):** Standalone F1 employee presentation refinements (optional replacement of `EmployeesPresenter` adapter when merged).
- [ ] **PR #113 (Issue #83):** Standalone F2 attendance presentation refinements (verified against `/attendance`).
- [ ] **PR #114 (Issue #84):** Warehouse detail components, manager & capacity metrics, staff & stock tabs.
- [ ] **PR #115 (Issue #85):** Product catalog, 5 inventory movement workflows, and soft-deactivation dialog.
- [ ] **PR #116 (Issue #86):** Router asset lifecycle, 4-dimension detail view, triple audit ledger, and async BullMQ report controls.
- [ ] **IPv4 Production Route (Issue #87):** UI components merged on `master`; production `/ip-management/page.tsx` container mounting still pending.

---

## 3. Modules Awaiting Backend-Owned Network Containers

As defined in the Phase 2 Working Agreement (`docs/contracts/phase-2-handoff.md`), backend developers own API client integration, React Query hooks, and page-level container composition. Frontend UI guards (`RoleGuard`, `hasPermission`, capability getters) govern UI presentation ONLY and never replace authoritative backend `@Roles` / `RolesGuard` / `JwtAuthGuard` enforcement. The following production pages must still be mounted by backend/container owners before preview retirement:

- [ ] `/warehouses/page.tsx` — Promote container from `warehouses-preview/page.tsx` using `useWarehouses` and warehouse mutation hooks.
- [ ] `/inventory/page.tsx` — Promote container from `inventory-preview/page.tsx` using `useProducts` and `useInventoryStock` / `useStockMovements`.
- [ ] `/routers/page.tsx` — Promote container from `routers-preview/page.tsx` using `useRouters` and triple-audit/report hooks.
- [ ] `/ip-management/page.tsx` — Promote container from `ip-preview/page.tsx` using `useIpAddresses` and import/history hooks.

---

## 4. Role & Action Permission Matrix (Summary)

| Role | Permitted Production Views | Permitted Actions | Strictly Denied Actions & Excluded Views |
| :--- | :--- | :--- | :--- |
| **ADMIN** | All approved Phase 2 production routes (`/dashboard`, `/employees`, `/attendance`, plus `comingSoon`-gated `/warehouses`, `/inventory`, `/routers`, `/ip-management`) | All employee/attendance/warehouse/product/inventory/router/IP actions, including `inventory.history`, `inventory.adjust`, `routers.audit`, `routers.export`, `ips.history`, `ips.import`, and deactivations. | Phase 3/4 & M3a modules (`/tracking`, `/tickets`, `/customers`, `/technicians`) excluded from Phase 2 navigation. |
| **WAREHOUSE_STAFF** | `/warehouses` (read-only), `/inventory`, `/routers` (all three `comingSoon`-gated until containers mount); selector API `employees.lookup` (`GET /employees/lookup` only) | Create/update products, record inventory movements (`inventory.movement`), view movement history (`inventory.history`), router onboarding/assign/transition/condition, view router audit histories (`routers.audit`). | `/employees` (`employees.view`), stock adjustments (`inventory.adjust`), warehouse mutations (`warehouses.manage`/`create`/`update`/`deactivate`), product deactivation (`products.deactivate`), `routers.export`, all IPv4 (`ips.*`), all attendance (`attendance.*`). |
| **CS (Customer Service)** | `/warehouses` (view-only), `/inventory` (stock read-only via `inventory.view`), `/routers` (view-only via `routers.view`) | Read warehouses, read product catalog & stock levels (`inventory.view`), read router list & details (`routers.view`). | `inventory.history` (`GET /inventory/movements` & `:id` DENIED), `inventory.movement`, `inventory.adjust`, `routers.audit` (DENIED), router mutations/export, IPv4 (`ips.*` DENIED), employees (`employees.*` DENIED), attendance (`attendance.*` DENIED). Excluded future views: `/customers`, `/tickets`. |
| **TECHNICIAN** | `/ip-management` (READ-ONLY via `ips.view`), `/routers` (view-only via `routers.view`); API-level `attendance.checkin` & `products.view` (no standalone `/products` web route; mobile attendance UI deferred) | Read IP pool list/detail (`ips.view`), read router list/detail (`routers.view`), API check-in/out (`attendance.checkin`). | `ips.history` (ADMIN-only), `ips.manage`, `ips.import`, `routers.audit` & router mutations/export, `/inventory` & `inventory.history` (DENIED — never substitute `/inventory` for `/products`), `/warehouses`, `/employees`, `/attendance` overview/overrides. |

---

## 5. Final X1 / #89 Browser Acceptance Preconditions

The final end-to-end acceptance ticket (#89 / X1) requires:
1. Merge of remaining pending PRs (#108, #113, #114, #115, #116) into `master`.
2. Mounting of remaining production route containers (`/warehouses`, `/inventory`, `/routers`, `/ip-management`).
3. Switching `comingSoon: false` on those 4 items in `nav-config.ts` only after container mounting is complete.
4. Backend RBAC + browser verification against live PostgreSQL and Redis services (recognizing frontend guards do not substitute for API authorization).
5. Retirement or safe redirection of preview URLs.

---

## 6. Explicit Scope Limitations & Deferred Routes

The following capabilities are explicitly deferred and must NOT be enabled in Phase 2 navigation:
- **Live Field Tracking (`/tracking`):** Postponed to future tracking epic.
- **Customer / CRM (`/customers`):** Postponed to CRM release.
- **Ticket Core System (`/tickets`):** Governed separately under M3a epic (#66 / #90).
- **Technician Work Orders (`/technicians`):** Postponed to field operations release.
- **Standalone Reports Center (`/reports`):** Module reports are embedded directly inside their respective pages (e.g. attendance, routers).
