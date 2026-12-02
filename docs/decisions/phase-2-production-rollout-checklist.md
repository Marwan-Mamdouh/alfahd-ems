# Phase 2 Production Rollout Checklist & Integration Dispositions (Issue #88 / F7)

**Document Reference:** `docs/decisions/phase-2-production-rollout-checklist.md`  
**Governing Issue:** [#88](https://github.com/Marwan-Mamdouh/alfahd-ems/issues/88) — [Phase 2][F7] Promote production navigation and finish action-level UI permissions  
**Authors:** @bahaashahin (Frontend Owner), @Marwan-Mamdouh (Project Lead / Handoff Partner)  
**Audience:** @Marwan-Mamdouh, @Hamadaae, @bahaashahin  
**Status:** Rollout Decision & Tracking Checklist

---

## 1. Existing Approved & Live Production Routes

- [x] `/dashboard` — Dashboard Overview (`RoleGuard` `dashboard.view` [`ADMIN`]; query deferred inside guard).
- [x] `/employees` — Employees Management (`RoleGuard` `employees.read` [`ADMIN`]; writes gated via `getEmployeeCapabilities`). `/employees-preview` redirects here.
- [x] `/attendance` — Attendance Tracking (`RoleGuard` `attendance.read` [`ADMIN`]; override/export gated via `getAttendanceCapabilities`). `/attendance-preview` redirects here.
- [x] `/ip-management` — IPv4 Pool Management (`RoleGuard` `ips.read` [`ADMIN`, `TECHNICIAN`]; `TECHNICIAN` is read-only; `CS`/`WAREHOUSE_STAFF` denied; admin actions gated via `getIpCapabilities`). `/ip-preview` redirects here.
- [x] `/auth/login`, `/auth/forgot-password`, `/auth/reset-password` — Public authentication and password reset flows.

---

## 2. Modules Awaiting Remaining UI / Container Integration

- [x] **Warehouse UI (#84):** Warehouse detail, manager selector, and deactivation dialog merged on `master` (container wiring pending #76).
- [x] **IPv4 Management & Integration (#80, #87):** Merged and live at `/ip-management`.
- [ ] **F1 / F2 Optional Presenter Refinements (#82, #83):** Alignment against `/employees` and `/attendance`.
- [ ] **F4 / B2 / B3 (#76, #77, #85):** Warehouse/Product/Inventory container & production UI mounting (`/warehouses`, `/inventory`).
- [ ] **F5 / B4 / B5 (#78, #79, #86):** Router onboarding, lifecycle, condition, custody, and audit container & route mounting (`/routers`).
- [ ] **B7 (#81) & A9 (#74):** Product reactivation (`products.reactivate`) and remaining async report/download wiring.

---

## 3. Modules Awaiting Production Page Composition

Frontend UI guards (`RoleGuard`, `hasPermission`, `get*Capabilities`) govern UI presentation ONLY and never replace authoritative backend `@Roles` / `RolesGuard` / `JwtAuthGuard` enforcement. The following production pages must still be mounted before setting `comingSoon: false` in `nav-config.ts` and retiring their previews:

- [ ] `/warehouses/page.tsx` — Mount container from #76 + #84 components (`RoleGuard` `warehouses.read`, `getWarehouseCapabilities`), then redirect `/warehouses-preview` → `/warehouses`.
- [ ] `/inventory/page.tsx` — Mount container from #76/#77/#85 (`RoleGuard` `products.read` or per-role tab visibility + `getProductCapabilities` / `getInventoryCapabilities`), update `/routers-preview` links in inventory forms, then redirect `/inventory-preview` → `/inventory`.
- [ ] `/routers/page.tsx` — Mount container from #78/#79/#86 (`RoleGuard` `routers.read`, `getRouterCapabilities`), then redirect `/routers-preview` → `/routers`.

---

## 4. Role & Action Permission Matrix (Summary)

| Role | Permitted Live Routes | Gated Nav Routes (`قريباً`) | Permitted Actions | Strictly Denied |
| :--- | :--- | :--- | :--- | :--- |
| **ADMIN** | `/dashboard`, `/employees`, `/attendance`, `/ip-management` | `/warehouses`, `/inventory`, `/routers` | All actions across employees, attendance, warehouses, products (incl. `products.deactivate`/`reactivate`), inventory (incl. `inventory.adjust`/`history`), routers (incl. `routers.export`/`history`), and IPv4 (incl. `ips.create/edit/reserve/archive/history/import`). | Excluded modules (`/tracking`, `/tickets`, `/customers`, `/technicians`, `/reports`, `/settings`). |
| **WAREHOUSE_STAFF** | None live yet (`getDefaultRouteForRole` → `null`) | `/warehouses`, `/inventory`, `/routers` | `employees.lookup`, `products.create/edit`, `inventory.read/move/history`, `routers.read/create/assign/transition/condition/history`. | `/dashboard`, `/employees`, `/attendance`, `/ip-management` (`ips.*` denied), `warehouses.create/edit/deactivate`, `products.deactivate/reactivate`, `inventory.adjust`, `routers.export`. |
| **CS** | None live yet (`getDefaultRouteForRole` → `null`) | `/warehouses`, `/inventory`, `/routers` | Read-only `warehouses.read`, `products.read`, `inventory.read`, `routers.read`. | `/dashboard`, `/employees`, `/attendance`, `/ip-management` (`ips.*` denied), `inventory.move/adjust/history`, `routers.create/assign/transition/condition/history/export`, warehouse/product writes. |
| **TECHNICIAN** | `/ip-management` (Read-Only; `getDefaultRouteForRole` → `/ip-management`) | `/inventory`, `/routers` | Read-only `ips.read`, `products.read`, `routers.read` (plus API check-in/out). | `/dashboard`, `/employees`, `/attendance`, `/warehouses`, `inventory.read/move/adjust/history`, all `ips.create/edit/reserve/archive/history/import`, all router mutations/history/export. |

---

## 5. Final X1 / #89 Browser Acceptance Preconditions

1. Merge remaining pending Phase 2 issues (#74, #76–#79, #81–#83, #85, #86) into `master`.
2. Mount remaining production route pages (`/warehouses`, `/inventory`, `/routers`) with A2 `RoleGuard` and `get*Capabilities`.
3. Flip `comingSoon` off in `apps/web/src/components/layout/nav-config.ts` only after each production route is wired.
4. Verify RBAC, RTL layout, shared `LoadingState`/`ErrorState`/`EmptyState`/`ForbiddenState`/`SuccessState` behavior, and authenticated downloads in browser against real PostgreSQL and Redis via Next.js `/api/*` rewrite.
5. Redirect remaining preview routes (`/warehouses-preview`, `/inventory-preview`, `/routers-preview`) to their live production equivalents.

---

## 6. Explicit Scope Limitations & Deferred Routes

The following capabilities are explicitly excluded from Phase 2 and omitted from `NAV_SECTIONS` and `PERMISSIONS`:
- **Live Field Tracking (`/tracking`)**
- **Customer / CRM (`/customers`)**
- **Tickets (`/tickets`)**
- **Technician Work Orders (`/technicians`)**
- **Standalone Reports & Settings (`/reports`, `/settings`)** and **Mobile (`apps/mobile`)**
