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
- **Preview Work Preservation:** All Phase 2 preview URLs (`/employees-preview`, `/attendance-preview`, `/ip-preview`, `/warehouses-preview`, `/inventory-preview`, `/routers-preview`) redirect via Next.js server `redirect()` to their live production routes. Excluded future-phase modules (`/tracking`, `/tickets`, `/customers`, `/technicians`, `/reports`, `/settings`, mobile) are completely removed from `NAV_SECTIONS` and `PERMISSIONS`.
- **Action-Level Granularity:** Coarse `*.manage` flags are completely removed in favor of A2 action-level keys (`*.read`, `*.create`, `*.edit`, `*.status`, `*.photo`, `*.override`, `*.report`, `*.deactivate`, `*.reactivate`, `*.move`, `*.adjust`, `*.history`, `*.assign`, `*.transition`, `*.condition`, `*.export`, `*.reserve`, `*.archive`, `*.import`).

---

## 2. Route Exposure Matrix

| Module | Preview Route | Production Route | Real Integration on Master | Required Permission | Safe to Expose Live | Dependency / Blocker |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Dashboard Overview** | N/A | `/dashboard` | **Yes** (`DashboardContent` gated inside `RoleGuard`) | `dashboard.view` (`ADMIN`) | **YES** | None |
| **Employee Management** | `/employees-preview` (**redirects** → `/employees`) | `/employees` | **Yes** (`EmployeesContainer` wired via #70/#73) | `employees.read` (`ADMIN`; writes via `employees.create/edit/status/photo`) | **YES** | Optional F1 presenter alignment (#82) |
| **Attendance Tracking** | `/attendance-preview` (**redirects** → `/attendance`) | `/attendance` | **Yes** (`AttendanceContainer` wired via #71) | `attendance.read` (`ADMIN`; actions via `attendance.override/report`) | **YES** | Optional F2 presenter alignment (#83) |
| **IPv4 Pool Management** | `/ip-preview` (**redirects** → `/ip-management`) | `/ip-management` | **Yes** (`IpAddressesContainer` wired via #80/#87) | `ips.read` (`ADMIN`, `TECHNICIAN` read-only; `CS`/`WAREHOUSE_STAFF` denied) | **YES** | None |
| **Warehouse Management** | `/warehouses-preview` (**redirects** → `/warehouses`) | `/warehouses` | **Yes** (`WarehousesContainer` wired via #76/#84) | `warehouses.read` (`ADMIN`, `WAREHOUSE_STAFF`, `CS`; writes `ADMIN` only) | **YES** | None |
| **Product & Inventory** | `/inventory-preview` (**redirects** → `/inventory`) | `/inventory` | **Yes** (`InventoryPage` wired via #76/#77/#85/#89) | `products.read` (`A`, `W`, `C`, `T`) in nav; `inventory.read` (`A`, `W`, `C`); `inventory.history` (`A`, `W`) | **YES** | None |
| **Router Asset Lifecycle** | `/routers-preview` (**redirects** → `/routers`) | `/routers` | **Yes** (`RoutersPage` wired via #78/#79/#86/#89) | `routers.read` (`A`, `W`, `C`, `T`; ops `A`/`W`; `routers.export` `A` only) | **YES** | None |
| **Excluded Modules** (`/tracking`, `/customers`, `/tickets`, `/technicians`, `/reports`, `/settings`) | N/A | Excluded | **No** (Explicitly excluded from Phase 2 scope) | Removed from `PERMISSIONS` | **NO** (Excluded from `NAV_SECTIONS`) | Future Phase (Out of Scope) |

---

## 3. Module Audit & Rationale

### 3.1. Live Production Routes (`/dashboard`, `/employees`, `/attendance`, `/ip-management`)
- **`/dashboard`:** `DashboardContent` is mounted inside `<RoleGuard permission="dashboard.view">` so unauthorized roles never fire `GET /users` on mount.
- **`/employees`:** Guarded by `employees.read` (`ADMIN`); `useEmployeesController` derives `EmployeeCapabilities` from `getEmployeeCapabilities(role)`. `/employees-preview` redirects to `/employees`.
- **`/attendance`:** Guarded by `attendance.read` (`ADMIN`); `useAttendanceController` derives `AttendanceCapabilities` from `getAttendanceCapabilities(role)`. `/attendance-preview` redirects to `/attendance`.
- **`/ip-management`:** Guarded by `ips.read` (`ADMIN`, `TECHNICIAN`). `TECHNICIAN` receives read-only pool/detail access; `CS` and `WAREHOUSE_STAFF` are denied in both sidebar and `RoleGuard`. `deriveIpCapabilities` delegates to `getIpCapabilities(role)`. `/ip-preview` redirects to `/ip-management`.

### 3.2. Promoted Supply Routes (`/warehouses`, `/inventory`, `/routers`)
- **`/warehouses`:** Guarded by `warehouses.read` (`ADMIN`, `WAREHOUSE_STAFF`, `CS`); writes restricted to `ADMIN`. `/warehouses-preview` redirects to `/warehouses`.
- **`/inventory`:** Guarded by `products.read` (`ADMIN`, `WAREHOUSE_STAFF`, `CS`, `TECHNICIAN`). `TECHNICIAN` sees the product catalog read-only and does not trigger warehouse, stock, movement, or technician-lookup queries; `CS` sees catalog and stock read-only; `ADMIN`/`WAREHOUSE_STAFF` have full operational access. `/inventory-preview` redirects to `/inventory`.
- **`/routers`:** Guarded by `routers.read` (`ADMIN`, `WAREHOUSE_STAFF`, `CS`, `TECHNICIAN`). `CS`/`TECHNICIAN` receive read-only access without triggering technician lookup or audit-history queries; `ADMIN` additionally receives report export (`routers.export`). `/routers-preview` redirects to `/routers`.

---

## 4. Preview Retirement Policy

A preview route `/{name}-preview` may ONLY be retired or redirected when ALL of the following criteria are met:
1. Its real production container and App Router page (`/{name}/page.tsx`) are merged into `origin/master`.
2. Action-level capabilities (`get*Capabilities`) and `RoleGuard` permissions match A2 (`docs/contracts/phase-2-handoff.md`).
3. Internal links pointing to `/{name}-preview` are updated to `/{name}`.
4. End-to-end browser verification (X1 / #89) confirms real data connectivity, shared loading/error/empty/forbidden/success states, and API authorization guards.
5. An explicit server-side `redirect("/{name}")` replaces the retired preview page so existing bookmarks remain functional.
