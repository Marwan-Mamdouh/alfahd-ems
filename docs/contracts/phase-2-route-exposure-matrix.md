# Phase 2 Route Exposure Matrix & Preview Lifecycle (Issue #88 / F7)

**Document Reference:** `docs/contracts/phase-2-route-exposure-matrix.md`  
**Governing Issue:** [#88](https://github.com/Marwan-Mamdouh/alfahd-ems/issues/88) — [Phase 2][F7] Promote production navigation and finish action-level UI permissions  
**Target Baseline:** `origin/master` (Post Phase 2 Frontend Deliveries)  
**Author:** @bahaashahin (Frontend Owner)  
**Status:** Approved Architectural Contract  

---

## 1. Executive Summary

This contract establishes the authoritative exposure rules for all frontend routes across Phase 2 modules. In accordance with Phase 2 governance rules:
- **No Mock Success Paths:** Navigation links must NEVER expose routes backed by mock/fake data or point to non-existent pages (avoiding 404s).
- **Safe Gating:** Modules whose frontend presentational UI is currently unmerged in pending PRs (#108, #113, #114, #115, #116) or awaiting backend-owned network container mounting must remain safely gated via `comingSoon: true` in `nav-config.ts`. Unsupported future-phase modules (`/tracking`, `/tickets`, `/customers`, `/technicians`) remain excluded from `NAV_SECTIONS`.
- **Preview Work Preservation:** Existing preview routes (`*-preview`) MUST NOT be deleted, broken, or blindly redirected until their corresponding real production replacements are merged into `master` and verified end-to-end.
- **Action-Level Granularity:** Action-level permissions (`*.view`, `*.manage`, `*.create`, `*.deactivate`, `*.export`, `*.import`) replace coarse `canManage` flags.

---

## 2. Route Exposure Matrix

| Module | Preview Route | Production Route | Real Integration on Master | Required Permission | Safe to Expose Live | Dependency / Blocker |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Dashboard Overview** | N/A | `/dashboard` | **Yes** (M1 baseline connected) | `dashboard.view` (`ADMIN`) | **YES** | None |
| **Employee Management** | `/employees-preview` | `/employees` | **Yes** (`EmployeesContainer` wired on `master` via #70/#73) | `employees.view` (`ADMIN`; writes gated by `employees.manage`) | **YES** | Optional F1 presenter alignment (PR #108) |
| **Attendance Tracking** | `/attendance-preview` | `/attendance` | **Yes** (`AttendanceContainer` wired on `master` via #71) | `attendance.view` (`ADMIN`) | **YES** | Optional F2 presenter alignment (PR #113) |
| **Warehouse Management** | `/warehouses-preview` | `/warehouses` | **Partial** (Preview wired to API; Production UI in PR #114) | `warehouses.view` (`ADMIN`, `WAREHOUSE_STAFF`, `CS`) | **NO** (Gated via `comingSoon`) | PR #114 merge + Production route mounting |
| **Product & Inventory** | `/inventory-preview` | `/inventory` | **Partial** (Preview wired to API; Production UI in PR #115) | `inventory.view` (`ADMIN`, `WAREHOUSE_STAFF`, `CS`; history requires `inventory.history`) | **NO** (Gated via `comingSoon`) | PR #115 merge + Production route mounting |
| **Router Asset Lifecycle** | `/routers-preview` | `/routers` | **Partial** (Preview wired to API; Production UI in PR #116) | `routers.view` (`ADMIN`, `WAREHOUSE_STAFF`, `CS`, `TECHNICIAN`; audit requires `routers.audit`) | **NO** (Gated via `comingSoon`) | PR #116 merge + Production route mounting |
| **IPv4 Pool Management** | `/ip-preview` | `/ip-management` | **Partial** (UI merged on `master`; Production route unmounted) | `ips.view` (`ADMIN`, `TECHNICIAN`; history requires `ips.history`) | **NO** (Gated via `comingSoon`) | Production route mounting |
| **Live Field Tracking** | N/A | `/tracking` | **No** (Explicitly excluded from Phase 2 scope) | `tracking.view` (`ADMIN`) | **NO** (Excluded from Phase 2 nav) | Future Phase (Out of Scope) |
| **Customer / CRM** | N/A | `/customers` | **No** (Explicitly excluded from Phase 2 scope) | `customers.view` (`ADMIN`, `CS`) | **NO** (Excluded from Phase 2 nav) | Future Phase (Out of Scope) |
| **Tickets Core** | N/A | `/tickets` | **No** (Explicitly excluded from Phase 2 scope) | `tickets.view` (`ADMIN`, `CS`) | **NO** (Excluded from Phase 2 nav) | M3a Epic (Out of Scope) |
| **Technician Work Orders**| N/A | `/technicians` | **No** (Explicitly excluded from Phase 2 scope) | `technicians.view` (`ADMIN`) | **NO** (Excluded from Phase 2 nav) | Future Phase (Out of Scope) |
| **Reports Center** | N/A | `/reports` | **No** (Module reports embedded inside modules) | `reports.view` (`ADMIN`) | **NO** (Gated via `comingSoon`) | Future Phase (Out of Scope) |
| **System Settings** | N/A | `/settings` | **No** (Explicitly excluded from Phase 2 scope) | `settings.manage` (`ADMIN`) | **NO** (Gated via `comingSoon`) | Future Phase (Out of Scope) |

---

## 3. Module Audit & Rationale

### 3.1. Employees
- **Current State:** `/employees` exists on `master`, wired to `EmployeesContainer` (`GET /employees` via `#70`/`#73`).
- **PR #108 Status:** Delivers standalone F1 HR presentation refinements; currently pending review.
- **Rollout Decision:** `/employees` remains active and exposed in production navigation behind `employees.view` (`ADMIN`), with administrative writes gated inside `EmployeesPresenter` / `useEmployeesController`. `/employees-preview` is retained until final X1 verification.

### 3.2. Attendance
- **Current State:** `/attendance` exists on `master`, wired to `AttendanceContainer` and live attendance API hooks (`#71`).
- **PR #113 Status:** Delivers standalone F2 attendance presentation refinements; `/attendance-preview` uses local demo fixtures.
- **Rollout Decision:** `/attendance` is active in `nav-config.ts` (`attendance.view` [`ADMIN`]), while `/attendance-preview` is preserved until X1 verification.

### 3.3. Warehouses
- **Current State:** `/warehouses-preview` exists and is connected to live API hooks (`useWarehouses`, etc.). No `/warehouses` production page exists on `master`.
- **PR #114 Status:** Completes warehouse detail views, manager capacity metrics, and movement logs.
- **Rollout Decision:** Navigation link `/warehouses` is updated to require `warehouses.view` (allowing CS, Warehouse Staff, and Admin visibility), but remains `comingSoon: true` until PR #114 is merged and backend mounts the production container.

### 3.4. Products & Inventory
- **Current State:** `/inventory-preview` connects to live API hooks. No `/inventory` production page exists on `master`.
- **PR #115 Status:** Delivers 5 movement workflows, catalog management, and soft-deactivation dialogs.
- **Rollout Decision:** Navigation link `/inventory` is updated to require `inventory.view`, remaining `comingSoon: true` until PR #115 merges.

### 3.5. Routers
- **Current State:** `/routers-preview` connects to live API hooks. No `/routers` production page exists on `master`.
- **PR #116 Status:** Delivers 4-dimension detail views, triple audit ledger, BullMQ report controls, and onboarding modes.
- **Rollout Decision:** Navigation link `/routers` is updated to require `routers.view`, remaining `comingSoon: true` until PR #116 merges.

### 3.6. IPv4 Addresses
- **Current State:** `/ip-preview` connects to live API hooks and updated Issue #87 UI components are merged on `master`, while no `/ip-management` production page exists yet on `master`.
- **Rollout Decision:** Navigation link `/ip-management` requires `ips.view` (strictly ADMIN and TECHNICIAN, denying CS and WAREHOUSE_STAFF), remaining `comingSoon: true` until the production `/ip-management` container page is mounted.

---

## 4. Preview Retirement Policy

A preview route `/{name}-preview` may ONLY be retired or redirected when ALL of the following criteria are met:
1. The corresponding feature PR has been merged into `origin/master`.
2. The backend owner has mounted the network-aware production container at `/{name}`.
3. End-to-end browser verification (X1 / #89) confirms real data connectivity, error handling, and authorization guards.
4. An explicit 301/308 redirect or deprecation notice is deployed to ensure bookmarks remain functional.
