# Phase 2 Route Exposure Matrix & Preview Lifecycle (Issue #88 / F7)

**Document Reference:** `docs/contracts/phase-2-route-exposure-matrix.md`  
**Governing Issue:** [#88](https://github.com/Marwan-Mamdouh/alfahd-ems/issues/88) — [Phase 2][F7] Promote production navigation and finish action-level UI permissions  
**Target Baseline:** `origin/master` (Post #70/#71/#73/#75/#80/#84/#87)  
**Authors:** @bahaashahin (Frontend Owner), @Marwan-Mamdouh (Reviewer / Integration)  
**Status:** Updated for Production Rollout

---

## 1. Executive Summary

This contract establishes the authoritative exposure rules for all frontend routes across Phase 2 modules. In accordance with [phase-2-handoff.md](phase-2-handoff.md):
- **No Mock Success Paths:** Navigation links must NEVER expose routes backed by mock/fake data or point to non-existent pages (avoiding 404s).
- **Safe Gating:** Supply modules whose production App Router containers are still pending (#76–#79, #85, #86) remain safely gated via `comingSoon: true` in `nav-config.ts`. Excluded future-phase modules (`/tracking`, `/tickets`, `/customers`, `/technicians`, `/reports`, `/settings`, mobile) are completely removed from `NAV_SECTIONS` and `PERMISSIONS`.
- **Preview Work Preservation:** Merged preview URLs (`/employees-preview`, `/attendance-preview`, `/ip-preview`) redirect via Next.js server `redirect()` to their live production routes. Unfinished preview routes (`/warehouses-preview`, `/inventory-preview`, `/routers-preview`) MUST NOT be deleted or redirected until their production containers are merged and mounted.
- **Action-Level Granularity:** Coarse `*.manage` flags are completely removed in favor of A2 action-level keys (`*.read`, `*.create`, `*.edit`, `*.status`, `*.photo`, `*.override`, `*.report`, `*.deactivate`, `*.reactivate`, `*.move`, `*.adjust`, `*.history`, `*.assign`, `*.transition`, `*.condition`, `*.export`, `*.reserve`, `*.archive`, `*.import`).

---

## 2. Route Exposure Matrix

| Module | Preview Route | Production Route | Real Integration on Master | Required Permission | Safe to Expose Live | Dependency / Blocker |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Dashboard Overview** | N/A | `/dashboard` | **Yes** (`DashboardContent` gated inside `RoleGuard`) | `dashboard.view` (`ADMIN`) | **YES** | None |
| **Employee Management** | `/employees-preview` (**redirects** → `/employees`) | `/employees` | **Yes** (`EmployeesContainer` wired via #70/#73) | `employees.read` (`ADMIN`; writes via `employees.create/edit/status/photo`) | **YES** | Optional F1 presenter alignment (#82) |
| **Attendance Tracking** | `/attendance-preview` (**redirects** → `/attendance`) | `/attendance` | **Yes** (`AttendanceContainer` wired via #71) | `attendance.read` (`ADMIN`; actions via `attendance.override/report`) | **YES** | Optional F2 presenter alignment (#83) |
| **IPv4 Pool Management** | `/ip-preview` (**redirects** → `/ip-management`) | `/ip-management` | **Yes** (`IpAddressesContainer` wired via #80/#87) | `ips.read` (`ADMIN`, `TECHNICIAN` read-only; `CS`/`WAREHOUSE_STAFF` denied) | **YES** | None |
| **Warehouse Management** | `/warehouses-preview` (**preserved**, guard `warehouses.read`) | `/warehouses` | **Partial** (UI merged via #84; container/route pending #76) | `warehouses.read` (`ADMIN`, `WAREHOUSE_STAFF`, `CS`; writes `ADMIN` only) | **NO** (Gated via `comingSoon`) | B2 (#76) container & route mounting |
| **Product & Inventory** | `/inventory-preview` (**preserved**, guard `inventory.move` [`A`, `W`] until per-tab gating) | `/inventory` | **Partial** (Preview wired to API; #76/#77/#85 pending) | `products.read` (`A`, `W`, `C`, `T`) in nav; `inventory.read` (`A`, `W`, `C`); `inventory.history` (`A`, `W`) | **NO** (Gated via `comingSoon`) | B2/B3/F4 (#76, #77, #85) merge & route mounting |
| **Router Asset Lifecycle** | `/routers-preview` (**preserved**, guard `routers.read`) | `/routers` | **Partial** (Preview wired to API; #78/#79/#86 pending) | `routers.read` (`A`, `W`, `C`, `T`; ops `A`/`W`; `routers.export` `A` only) | **NO** (Gated via `comingSoon`) | B4/B5/F5 (#78, #79, #86) merge & route mounting |
| **Excluded Modules** (`/tracking`, `/customers`, `/tickets`, `/technicians`, `/reports`, `/settings`) | N/A | Excluded | **No** (Explicitly excluded from Phase 2 scope) | Removed from `PERMISSIONS` | **NO** (Excluded from `NAV_SECTIONS`) | Future Phase (Out of Scope) |

---

## 3. Module Audit & Rationale

### 3.1. Live Production Routes (`/dashboard`, `/employees`, `/attendance`, `/ip-management`)
- **`/dashboard`:** `DashboardContent` is mounted inside `<RoleGuard permission="dashboard.view">` so unauthorized roles never fire `GET /users` on mount.
- **`/employees`:** Guarded by `employees.read` (`ADMIN`); `useEmployeesController` derives `EmployeeCapabilities` from `getEmployeeCapabilities(role)`. `/employees-preview` redirects to `/employees`.
- **`/attendance`:** Guarded by `attendance.read` (`ADMIN`); `useAttendanceController` derives `AttendanceCapabilities` from `getAttendanceCapabilities(role)`. `/attendance-preview` redirects to `/attendance`.
- **`/ip-management`:** Guarded by `ips.read` (`ADMIN`, `TECHNICIAN`). `TECHNICIAN` receives read-only pool/detail access; `CS` and `WAREHOUSE_STAFF` are denied in both sidebar and `RoleGuard`. `deriveIpCapabilities` delegates to `getIpCapabilities(role)`. `/ip-preview` redirects to `/ip-management`.

### 3.2. Gated Supply Routes (`/warehouses`, `/inventory`, `/routers`)
- **`/warehouses`:** Warehouse UI (#84) is merged on `master`, while container wiring (#76) is still open. Remains `comingSoon: true` in `nav-config.ts`; `/warehouses-preview` is preserved with `RoleGuard permission="warehouses.read"`.
- **`/inventory`:** Remains `comingSoon: true` pending #76/#77/#85. `/inventory-preview` is preserved with `RoleGuard permission="inventory.move"` (`ADMIN`, `WAREHOUSE_STAFF`) so `CS` and `TECHNICIAN` are not exposed to ungated stock queries/write buttons on direct preview access before per-tab capability gating ships.
- **`/routers`:** Remains `comingSoon: true` pending #78/#79/#86. `/routers-preview` is preserved with `RoleGuard permission="routers.read"` (internal write controls already check `ADMIN` / `WAREHOUSE_STAFF`).

---

## 4. Preview Retirement Policy

A preview route `/{name}-preview` may ONLY be retired or redirected when ALL of the following criteria are met:
1. Its real production container and App Router page (`/{name}/page.tsx`) are merged into `origin/master`.
2. Action-level capabilities (`get*Capabilities`) and `RoleGuard` permissions match A2 (`docs/contracts/phase-2-handoff.md`).
3. Internal links pointing to `/{name}-preview` are updated to `/{name}`.
4. End-to-end browser verification (X1 / #89) confirms real data connectivity, shared loading/error/empty/forbidden/success states, and API authorization guards.
5. An explicit server-side `redirect("/{name}")` replaces the retired preview page so existing bookmarks remain functional.
