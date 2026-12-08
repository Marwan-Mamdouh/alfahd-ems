# Alfahd EMS — Phase 3 Proactive Frontend Proposal & Implementation Roadmap

- **Status:** Preliminary Proposal (Pending @Marwan-Mamdouh Contract Freeze & Issue Creation)
- **Author:** @bahaashahin (Frontend Developer)
- **Reviewer / Project Lead:** @Marwan-Mamdouh
- **Repository Baseline:** `origin/master` (`e9011a8`)
- **Branch:** `feat/phase-3-frontend-foundation`
- **Governing Sources:** `PLAN.md`, `GLOSSARY.md`, `docs/contracts/m3a-ticket-core-implementation.md`, `docs/contracts/phase-2-handoff.md`, `docs/contracts/phase-2-route-exposure-matrix.md`, `packages/types/src/index.ts`

> [!IMPORTANT]
> **Preliminary Status & Boundary Notice:**
> Formal Phase 3 GitHub issues and OpenAPI snapshots have not yet been finalized. All new data contracts, permission keys, and route proposals in this document are **preliminary**. No production navigation (`NAV_SECTIONS`), production permissions (`PERMISSIONS`), shared `@alfahd/types`, or backend files have been altered. All implemented UI components live behind isolated preview workspaces (`/*-preview`) backed by local fixtures.

---

## 1. Repository Audit Summary (Post-Phase 2 Baseline)

Verified against `origin/master` (`e9011a8`):

- **Phase 2 Production Modules Live:** `/dashboard`, `/employees`, `/attendance`, `/warehouses`, `/inventory`, `/routers`, `/ip-management`. Retired Phase 2 preview routes redirect server-side to their live routes (`docs/contracts/phase-2-route-exposure-matrix.md`).
- **Shared Enums Already Present in `@alfahd/types` (`packages/types/src/index.ts`):**
  - `TicketStatus`: `PENDING | ASSIGNED | IN_PROGRESS | COMPLETED | CANCELLED`
  - `TicketType`: `INSTALLATION | TECHNICAL_ISSUE | COMPLAINT | MAINTENANCE`
  - `TicketPriority`: `LOW | MEDIUM | HIGH | URGENT`
  - `CustomerStatus`: `ACTIVE | INACTIVE | SUSPENDED`
  - `UserStatus`: `ACTIVE | ON_LEAVE | INACTIVE`
  - `IpStatus`: `FREE | RESERVED` (with `IpHistoryAction`: `CREATE | RESERVE | RELEASE | ARCHIVE | UNARCHIVE | UPDATE_METADATA`)
  - `RouterStatus`: 8-state lifecycle including `ASSIGNED_TO_TECHNICIAN` and `INSTALLED_AT_CUSTOMER`
- **Phase 3 Backend Status on `master`:** M3a/M3b/M3c controllers, Drizzle tables (`customers`, `tickets`, `ticket_status_history`, `ticket_photos`, `technician_locations`, `ticket_routes`, `device_tokens`), and OpenAPI snapshots are **not yet merged** into `apps/api`.
- **Web Stack (`apps/web`):** Next.js `16.4.6` (App Router), React `19.3.1`, TypeScript 6, Tailwind CSS v4, `@base-ui/react` (`^1.7.0`), `lucide-react`, `react-hook-form` + `zod`, `@tanstack/react-query`, `zustand`, Vitest (`^5.1.2`) + Testing Library + Playwright. `leaflet` is **not yet installed** in `apps/web/package.json`.

---

## 2. Phase 3 Scope vs. M4 CRM & Phase 4 Boundaries

| Domain | Included in Phase 3 (M3a / M3b / M3c) | Explicitly Excluded (M4 CRM / Phase 4 / M5 Mobile) |
| :--- | :--- | :--- |
| **Tickets (M3a)** | Ticket list, details, create form, manual assign/unassign, status timeline, completion proof photos (mandatory $\ge 1$ for `INSTALLATION`), CS cancellation with mandatory reason, CS satisfaction rating (1–5) on `COMPLETED`, close-time router/IP handoff display | Automated push triggers (M3c), PDF/Excel ticket summary reports (`report_jobs`, M4b), technician mobile task execution (`M5a`) |
| **Customers (M3a Stub)** | Minimal subscriber stub: `id`, `name`, `phone`, `address`, `gpsLat`, `gpsLng`, `status` (`ACTIVE \| INACTIVE \| SUSPENDED`), `createdAt`, `updatedAt` | **M4a/M4b Full CRM:** `nationalId`, `subscriptionPlan`, billing accounts, invoices, contracts, automatic IP release on customer deactivation, full CRM search by national ID |
| **Technicians (M3a/M3b)** | Technician roster view for dispatch/CS/Admin, documented `UserStatus` (`ACTIVE \| ON_LEAVE \| INACTIVE`), optional attendance check-in summary, assigned tickets list, manual assignment controls | Invented workload scoring or availability formulas, technician performance Excel/PDF reports (M4b), offline check-in sync (M5b) |
| **Morning Assignment (M3b)** | Presentational review board for daily assignment suggestions, unplaceable `PENDING` tickets notice, CS review/confirm UX proposal, manual assign/reassign UX | Client-side or backend assignment algorithms, auto-confirm timers (explicitly forbidden by `PLAN.md` §3 M3b), notification dispatch logic |
| **Live Tracking (M3c)** | Leaflet.js + OpenStreetMap map shell structure, selectable technician list, location markers, online/offline/unavailable-location states, last-update timestamp, active `IN_PROGRESS` ticket reference | Unauthorized WebSocket/Socket.io client integration before `ping-schema` freeze, FCM push delivery, route history cleanup jobs, native Android GPS pings |
| **IP Management Extensions** | Read-only ticket IP reservation badge & M3a close-time `RESERVE` transition summary reusing existing Phase 2 IP components | Duplicating `/ip-management` CRUD, CSV bulk import, or customer FK binding (`M4a`) |

---

## 3. Proposed Pages, Routes & Exposure Policy

Following `docs/contracts/phase-2-route-exposure-matrix.md`, no route may enter `NAV_SECTIONS` or production `PERMISSIONS` until backend endpoints, OpenAPI snapshots, and QA acceptance are complete.

| Module | Milestone | Isolated Preview Route (Implemented Now) | Proposed Production Route (Future) | Production Guard (Proposed) |
| :--- | :---: | :--- | :--- | :--- |
| **Ticket Management** | M3a | `/tickets-preview` | `/tickets`, `/tickets/[id]` | `tickets.read` (`ADMIN`, `CS`, `TECHNICIAN` scoped) |
| **Customer Stub** | M3a | `/customers-preview` | `/customers` (stub → CRM in M4b) | `customers.read` (`ADMIN`, `CS`) |
| **Technician Operations** | M3a/M3b | `/technicians-preview` | `/technicians` | `technicians.read` (`ADMIN`, `CS`) |
| **Morning Assignment** | M3b | `/morning-assignment-preview` | `/morning-assignment` | `assignments.review` (`ADMIN`, `CS`) |
| **Live Tracking** | M3c | `/tracking-preview` | `/tracking` | `tracking.view` (`ADMIN`, `CS`) |

> [!NOTE]
> All `/*-preview` pages created in this branch are gated by the existing approved `dashboard.view` (`ADMIN`) permission and omitted from `NAV_SECTIONS`.

---

## 4. Component Hierarchy

```text
apps/web/src/
├── phase3-proposal/
│   ├── contracts.ts                 # PRELIMINARY typed interfaces & capability shapes
│   ├── permissions-proposal.ts      # PRELIMINARY RBAC matrix & nav proposal (not wired to prod)
│   └── fixtures.ts                  # Isolated Arabic/English preview datasets
├── components/
│   ├── tickets/
│   │   ├── ticket-badges.tsx        # TicketStatusBadge, TicketPriorityBadge, TicketTypeBadge
│   │   ├── ticket-filters.tsx       # Search + status, type, priority, technician filters
│   │   ├── ticket-table.tsx         # Reuses DataTable + TablePagination
│   │   ├── ticket-form.tsx          # Create ticket form with Zod/manual validation & submit lock
│   │   ├── ticket-ip-extension-card.tsx # Reuses IpOperationalStatusBadge for ticket IP preview
│   │   ├── ticket-action-dialogs.tsx    # Assign, Cancel (reason), Rating (1-5), Photo proof preview
│   │   ├── ticket-detail.tsx        # Details, customer stub, hardware/IP, photos, history timeline
│   │   └── tickets-preview-workspace.tsx
│   ├── customers/
│   │   ├── customer-status-badge.tsx
│   │   ├── customer-table.tsx       # Reuses DataTable + TablePagination
│   │   ├── customer-form.tsx        # Strict M3a stub fields only (no M4 CRM fields)
│   │   ├── customer-detail.tsx      # Stub details + M3a/M4 boundary notice
│   │   └── customers-preview-workspace.tsx
│   ├── technicians/
│   │   ├── technician-availability-badge.tsx # UserStatus + check-in indicator (no invented math)
│   │   ├── technician-table.tsx     # Reuses DataTable + EmployeeAvatar
│   │   ├── technician-detail.tsx    # Profile, availability, assigned tickets, assign control
│   │   └── technicians-preview-workspace.tsx
│   ├── morning-assignment/
│   │   ├── morning-assignment-board.tsx # Presentational suggestion review + unplaced PENDING list
│   │   └── morning-assignment-preview-workspace.tsx
│   └── tracking/
│       ├── tracking-status-badge.tsx
│       ├── tracking-technician-list.tsx
│       ├── tracking-map-panel.tsx   # Leaflet.js + OSM architecture-ready viewport + markers
│       └── tracking-preview-workspace.tsx
```

---

## 5. Forms, Tables, Search & Filtering Requirements

### 5.1 Tables
- **Tickets Table:** Ticket Number (`TCK-YYYYMMDD-XXXX`, `dir="ltr"`, monospace), Type badge, Priority badge, Status badge, Customer Name + Phone, Assigned Technician (or unassigned badge), Created At, Row Actions (`عرض التفاصيل`, `تعيين فني`, `إلغاء`, `تقييم`).
- **Customer Stub Table:** Name, Phone (`dir="ltr"`), Address, GPS coordinates status (`متاح` / `غير محدد`), Status badge (`ACTIVE | INACTIVE | SUSPENDED`), Created At.
- **Technicians Table:** Avatar (`EmployeeAvatar`) + Name, Warehouse, `UserStatus` badge (`ACTIVE | ON_LEAVE | INACTIVE`), Attendance check-in status (if available), Active Tickets count (display-only from backend/fixture), Actions (`عرض التفاصيل`, `تعيين تذكرة`).
- **Morning Assignment Suggestion Table/Cards:** Ticket Number, Type, Priority, Customer Area, Suggested Technician, Unplaceable `PENDING` queue section, Confirm/Reassign controls (proposal).

### 5.2 Forms & Client-Side Validation
1. **Create Ticket Form (`POST /tickets`):**
   - `customerId` (required UUID from stub selector).
   - `type` (required `TicketType`: `INSTALLATION | TECHNICAL_ISSUE | COMPLAINT | MAINTENANCE`).
   - `priority` (required `TicketPriority`: default `MEDIUM`).
   - `description` (required, trimmed, min 10 chars, max 2000 chars).
   - Optional pre-association preview fields (`assignedRouterId`, `assignedIpId` — subject to contract confirmation on whether set at creation or assignment).
   - Duplicate submission lock (`isSubmitting || localSubmitting`) + server error preservation.
2. **Customer Stub Form (`POST /customers` / `PATCH /customers/:id`):**
   - `name` (required, 2–255 chars), `phone` (required, Egyptian phone format/length check, 7–50 chars), `address` (required, 5–255 chars), `gpsLat` (optional in stub or `-90..90`), `gpsLng` (optional `-180..180`), `status` (`ACTIVE | INACTIVE | SUSPENDED`).
   - Strictly forbids M4 fields (`nationalId`, `subscriptionPlan`).
3. **Ticket Action Dialogs:**
   - **Assign/Reassign:** Technician selector restricted to eligible `ACTIVE` technicians (`ON_LEAVE` and `INACTIVE` excluded from new assignment choices, matching `PLAN.md` §3 M3b & Phase 2 lookup semantics).
   - **Cancel Ticket:** Mandatory non-blank `reason` ($\ge 3$ chars).
   - **CS Satisfaction Rating:** Integer `1..5` required (`COMPLETED` tickets only), optional `feedback`.
   - **Completion Photo Upload Preview:** Client-side MIME (`image/jpeg`, `image/png`) and size ($\le 5\text{ MB}$) guard mirroring `m3a-ticket-core-implementation.md` §6.B; enforces $\ge 1$ photo warning on `INSTALLATION` tickets before closure.

### 5.3 Search & Filtering
- **Tickets:** `search` (ticket number, customer name/phone, description), `status`, `type`, `priority`, `assignedTechnicianId`, `customerId`, `from` / `to` date range. Page resets to `1` on filter change.
- **Customers (Stub):** `search` (name, phone, address), `status`.
- **Technicians:** `search` (name), `status` (`ACTIVE | ON_LEAVE | INACTIVE`), `warehouseId`.
- **Tracking:** `search` (technician name), online/offline filter.

---

## 6. Responsive Design, Arabic RTL & Accessibility Requirements

- **Arabic RTL (`dir="rtl"`, `lang="ar"`):** Root layout uses `Cairo` font and RTL flow. Technical identifiers (ticket numbers `TCK-...`, phone numbers, GPS coordinates, IPv4 addresses, router serials) render inside explicit `dir="ltr"` monospace spans so numerals and punctuation never scramble.
- **Logical CSS Properties:** Use `ms-*`, `me-*`, `ps-*`, `pe-*`, `text-start` instead of directional left/right assumptions when positioning icons or badges.
- **Responsive Breakpoints:**
  - Summary KPI grids: `grid-cols-2 lg:grid-cols-4`.
  - Filter bars: stack vertically on mobile (`flex-col sm:flex-row`).
  - `DataTable`: horizontal scroll wrapper (`overflow-x-auto`) + `hideOnMobile: true` for secondary columns.
  - Tracking split-pane: stacked list + map on mobile, 12-column split (`lg:col-span-4` list + `lg:col-span-8` map) on desktop.
- **Accessibility (WCAG 2.1 AA alignment):**
  - Shared state primitives (`LoadingState` `role="status" aria-busy="true"`, `ErrorState` `role="alert" aria-live="assertive"`, `EmptyState` `role="status"`).
  - Native `<button>`, `<label htmlFor="...">`, explicit `aria-label` on icon-only actions, `aria-invalid` + `aria-describedby` on invalid form fields.
  - Accessible dialogs built on `@/components/ui/dialog` (`@base-ui/react/dialog` focus trap, ESC close, backdrop dismissal).
  - Keyboard-navigable rating stars (`radiogroup` / explicit buttons with `aria-checked` and `aria-label`).

---

## 7. Proposed Permission Requirements (PRELIMINARY)

> [!WARNING]
> These permission keys are **NOT** added to `apps/web/src/core/permissions/permissions.ts`. They require @Marwan-Mamdouh's sign-off against the backend `@Roles()` guards.

| Proposed Key | `ADMIN` | `CS` | `WAREHOUSE_STAFF` | `TECHNICIAN` | Governing Reference |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `tickets.read` | Yes | Yes | No (TBD) | Yes (own only) | `m3a-ticket-core-implementation.md` §9 |
| `tickets.create` | Yes | Yes | No | No | `m3a-ticket-core-implementation.md` §9 |
| `tickets.assign` | Yes | Yes | No | No | `m3a-ticket-core-implementation.md` §9 |
| `tickets.start` | Yes | No | No | Yes (own only) | `m3a-ticket-core-implementation.md` §9 |
| `tickets.complete` | Yes | No | No | Yes (own only) | `m3a-ticket-core-implementation.md` §9 |
| `tickets.cancel` | Yes | Yes | No | No | `m3a-ticket-core-implementation.md` §9 |
| `tickets.photos.upload` | Yes | No | No | Yes (own only) | `m3a-ticket-core-implementation.md` §9 |
| `tickets.rate` | Yes | Yes | No | No | `m3a-ticket-core-implementation.md` §8 & §9 |
| `customers.read` | Yes | Yes | No | TBD (ticket read-only) | `m3a-ticket-core-implementation.md` §3 & §4 |
| `customers.create` / `customers.edit` | Yes | Yes | No | No | `PLAN.md` §3 M3a / `usecase.md` |
| `technicians.read` | Yes | Yes | Existing lookup | No | `PLAN.md` §3 M3b |
| `assignments.review` / `assignments.confirm` | Yes | Yes | No | No | `PLAN.md` §3 M3b |
| `tracking.view` | Yes | Yes (TBD) | No | No | `PLAN.md` §3 M3c (Open Question #5) |

---

## 8. Existing Reusable Phase 2 Components

- `StatusBadge` (`apps/web/src/components/shared/status-badge.tsx`) — reused by Ticket, Customer, Technician, and Tracking badges.
- `DataTable` & `TablePagination` (`apps/web/src/components/shared/data-table/`) — reused by Tickets, Customers, and Technicians tables.
- `PageHeader` (`apps/web/src/components/shared/page-header/page-header.tsx`) — reused across preview workspaces.
- `LoadingState`, `ErrorState`, `EmptyState`, `ForbiddenState`, `SuccessState` (`apps/web/src/components/shared/states/index.tsx`) — reused across all views.
- `Dialog`, `Button`, `Input`, `Label`, `Card` (`apps/web/src/components/ui/`) — reused across all forms and modals.
- `EmployeeAvatar` (`apps/web/src/components/employees/employee-table.tsx`) — reused in Technician table and Tracking list.
- `IpOperationalStatusBadge` / `IpStatusBadge` (`apps/web/src/components/ip-addresses/ip-status-badge.tsx`) — reused in `TicketIpExtensionCard` without duplicating Phase 2 IP management.
- `Remote<T>`, `Page<T>`, `Mutation<T>`, `ActionState`, `HistoricalPerson` patterns (`apps/web/src/phase2-handoff/interfaces.ts`) — mirrored in `apps/web/src/phase3-proposal/contracts.ts`.

---

## 9. Backend Dependencies & Preliminary Data Contracts

All preliminary interfaces are isolated in [`apps/web/src/phase3-proposal/contracts.ts`](../../apps/web/src/phase3-proposal/contracts.ts) and labeled `@preliminary`.

1. **M3a Tickets (`docs/contracts/m3a-ticket-core-implementation.md`):**
   - Requires `POST/GET /tickets`, `GET /tickets/:id`, `POST /tickets/:id/assign`, `POST /tickets/:id/start`, `POST /tickets/:id/complete`, `POST /tickets/:id/cancel`, `POST /tickets/:id/photos`, `POST /tickets/:id/rating`.
   - **Unresolved:** Exact pagination envelope (`{ data, meta }` vs `{ data: { items, total } }`), whether `GET /tickets/:id` embeds `customer`, `assignedRouter`, `assignedIp`, `history`, and `photos` in one payload or separate endpoints, and how `assignedRouterId` / `assignedIpId` are attached prior to completion.
2. **M3a Customer Stub:**
   - Requires `GET /customers`, `GET /customers/:id`, `POST /customers`, `PATCH /customers/:id` (stub fields only).
   - **Unresolved:** Whether `PATCH /customers/:id/status` is separate or part of `PATCH /customers/:id`, and whether `CS` can edit stub coordinates in M3a or only capture text address until M4b.
3. **M3b Morning Assignment:**
   - Requires suggestion generation/read endpoint, CS confirm endpoint, manual assign/reassign endpoint, and `push-payload` card freeze.
   - **Unresolved:** Exact balancing metric (`PLAN.md` §3 M3b), batch schedule time (OI-05), batch TTL/expiration, partial vs. all-or-nothing batch confirmation, and override reason requirements.
4. **M3c Live Tracking:**
   - Requires `ping-schema` card freeze, Socket.io + Redis adapter gateway, REST initial snapshot for live technician locations, and route history query.
   - **Unresolved:** GPS polling interval (OI-10), offline staleness threshold (e.g., how many minutes without ping marks `OFFLINE`), `CS` visibility on live tracking map, and OpenStreetMap tile provider / CSP headers for `leaflet` in `next.config.ts`.

---

## 10. Proposed GitHub Issue Breakdown (For Marwan's Review)

> [!CAUTION]
> **Do not create these issues automatically.** Marwan will review this proposal and open the official Phase 3 issues.

| Proposed ID | Title | Scope & Deliverables | Estimate (hrs) | Blocked By |
| :---: | :--- | :--- | :---: | :--- |
| **P3-F0** | Phase 3 Contract Freeze & OpenAPI Snapshot | Freeze M3a/M3b/M3c OpenAPI, `ping-schema`, `push-payload`, `@alfahd/types` DTOs, RBAC matrix | 4–6h (Backend/WS-P) | M3a/M3b/M3c backend |
| **P3-F1** | Phase 3 API Clients, Query Keys & Navigation Promotion | `core/api/tickets.ts`, `customers.ts`, `tracking.ts`, React Query hooks, promote `PERMISSIONS` & `NAV_SECTIONS` | 6–8h | P3-F0 |
| **P3-F2** | Ticket Core List, Filters & Creation UI (M3a) | Wire `TicketTable`, `TicketFilters`, `TicketForm` to live `/tickets` endpoints + E2E tests | 6–8h | P3-F1 |
| **P3-F3** | Ticket Detail, Transitions, Photos, Rating & M2b/IP Handoff (M3a) | Wire `TicketDetail`, action dialogs, multipart photo upload, close-time router/IP status verification | 8–10h | P3-F1, P3-F2 |
| **P3-F4** | Customer Stub Management UI (M3a) | Wire `CustomerTable`, `CustomerForm`, `CustomerDetail` (strictly stub-only; M4 CRM deferred) | 4–6h | P3-F1 |
| **P3-F5** | Technician Operations & Availability View | Wire `TechnicianTable`, `TechnicianDetail`, `/employees/lookup` + attendance check-in summary | 4–6h | P3-F1 |
| **P3-F6** | Morning Batch Assignment Review Board (M3b) | Wire `MorningAssignmentBoard` to M3b suggestion/confirm/reassign endpoints | 6–8h | P3-F0, P3-F1 |
| **P3-F7** | Live Technician Tracking Map (M3c) | Install `leaflet` + `@types/leaflet`, configure OSM CSP/tiles, integrate Socket.io + REST snapshot | 8–12h | P3-F0 (M3c + `ping-schema`) |
| **P3-F8** | Phase 3 Browser Acceptance Suite & Preview Retirement | Playwright specs + redirect retired `/*-preview` routes per exposure matrix | 4–6h | P3-F2..P3-F7 |

**Total Estimated Remaining Frontend Effort (Post-Proposal):** ~46–64 person-hours (excluding P3-F0 backend freeze).

---

## 11. Acceptance Criteria (Preliminary)

1. **Zero Premature Production Exposure:** `NAV_SECTIONS` and `PERMISSIONS` remain strictly Phase 2; no undocumented network calls or React Query hooks exist for unmerged endpoints.
2. **State Machine Integrity:** Ticket action controls mirror the M3a transition whitelist (`PENDING → ASSIGNED → IN_PROGRESS → COMPLETED`, cancellation from non-terminal states with mandatory reason, rating only on `COMPLETED`, installation completion blocked with `< 1` photo).
3. **M3a Stub Discipline:** Customer stub components contain zero M4 CRM fields (`nationalId`, `subscriptionPlan`, billing).
4. **Prop-Driven Isolation:** All Phase 3 UI components accept typed props (`Remote<T>`, `Mutation<T>`, `ActionState`, callbacks) and render loading, empty, error, and populated states cleanly.
5. **RTL, Accessibility & Quality Gates:** `pnpm --filter @alfahd/types build`, `pnpm --filter fahd-dashboard typecheck`, `pnpm --filter fahd-dashboard lint`, `pnpm --filter fahd-dashboard test`, and `pnpm --filter fahd-dashboard build` pass with zero errors.

---

## 12. Open Questions Requiring @Marwan-Mamdouh's Review

1. **Ticket List Envelope & Detail Hydration:** Will `GET /tickets` use the HR `{ data, meta }` envelope or the Supply `{ data: { items, total } }` envelope? Does `GET /tickets/:id` embed `customer`, `photos`, `history`, `router`, and `ipAddress`, or require separate calls?
2. **Router & IP Association Timing on Installation Tickets:** Are `assignedRouterId` and `assignedIpId` selected at ticket creation (CS), at assignment, or automatically by the backend at completion (`GLOSSARY.md` mentions automatic selection of a free IP for an eligible installation ticket)?
3. **Customer Stub Scope in M3a:** Can `CS` update customer stub GPS coordinates (`gpsLat`, `gpsLng`) during M3a ticket creation, or is map-picker GPS capture strictly deferred to M4b (`PLAN.md` §3 M4b)?
4. **Technician Availability & Workload Display:** Which exact fields will the dispatch technician endpoint return (e.g., `UserStatus`, today's attendance `checkInAt`, active ticket count)? May `CS` access `/employees/lookup` or a dedicated `/technicians` endpoint?
5. **M3b Morning Assignment Rules (OI-05 & Balancing Metric):** What balancing metric was finalized, can CS partially approve/reject suggestions vs. confirm the full batch, and can `ADMIN` or `CS` override/reassign after confirmation?
6. **M3c Live Tracking Access & Tech Stack:** Does `CS` get `tracking.view` alongside `ADMIN`? Should `leaflet` + `react-leaflet` (or vanilla `leaflet` wrapper) be approved with OpenStreetMap tile URLs (`https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png`) in Next.js CSP?
7. **Technician Web Access to Tickets:** Since mobile is deferred to M5, will `TECHNICIAN` use `/tickets` on the web dashboard during Phase 3 to start/complete/upload photos, or only `ADMIN`/`CS`?

---

## 13. Implemented vs. Remaining Functionality Matrix

| Capability | Status in This PR | Remaining Work (After Contract Freeze) |
| :--- | :--- | :--- |
| Phase 3 Proposal & Roadmap (`docs/plans/phase-3-frontend-proposal.md`) | **Implemented** | Marwan review & official GitHub issue creation |
| Preliminary Contracts, Proposed Permissions & Fixtures (`src/phase3-proposal/`) | **Implemented (Isolated)** | Align with frozen OpenAPI & promote approved permissions |
| Ticket Core UI (`src/components/tickets/` + `/tickets-preview`) | **Implemented (Presentational + Tests)** | API client, React Query hooks, multipart photo upload wiring |
| Ticket IP Extension (`TicketIpExtensionCard`) | **Implemented (Reuses Phase 2 badge)** | Wire live IP reservation status on ticket detail |
| Customer Stub UI (`src/components/customers/` + `/customers-preview`) | **Implemented (Presentational + Tests)** | Wire `/customers` API & search once M3a endpoint merges |
| Technician Operations UI (`src/components/technicians/` + `/technicians-preview`) | **Implemented (Presentational + Tests)** | Wire approved technician availability/dispatch endpoint |
| Morning Assignment UI (`src/components/morning-assignment/` + `/morning-assignment-preview`) | **Implemented (Presentational + Tests)** | Wire M3b suggestion, confirm, and reassign endpoints |
| Live Tracking UI Structure (`src/components/tracking/` + `/tracking-preview`) | **Implemented (OSM/Leaflet-ready Shell + Tests)** | Install `leaflet`, render live tiles, connect Socket.io + REST snapshot |
| Production Navigation & Permissions (`nav-config.ts`, `permissions.ts`) | **Intentionally Unchanged** | Promote module-by-module upon acceptance |
