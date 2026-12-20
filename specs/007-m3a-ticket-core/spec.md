# Feature Specification: Milestone M3a — Ticket Core

**Feature Directory**: `specs/007-m3a-ticket-core`  
**Stream & Wave**: `WS-C` (Ahmed) + `WS-P` (Marwan, migrations & contract freeze) · Wave 4  
**Created**: 2026-12-11  
**Status**: Approved (Locked by `PLAN.md` + `docs/contracts/m3a-ticket-core-implementation.md`)  
**Source of Truth**: `PLAN.md` §3 M3a, §4; `docs/contracts/m3a-ticket-core-implementation.md`; `docs/contracts/allocate-ip.md`; `docs/contracts/router-transition.md`; `docs/contracts/phase-3-4-openapi-conventions.md`; `GLOSSARY.md`

---

## Clarifications

### Session 2026-12-11
- Q: Keep 4 ticket types or drop `MAINTENANCE`? → A: Retain all 4 `TICKET_TYPES` (`INSTALLATION`, `TECHNICAL_ISSUE`, `COMPLAINT`, `MAINTENANCE`); `TECHNICAL_ISSUE` and `MAINTENANCE` default to `HIGH` priority when omitted on creation, while `INSTALLATION` and `COMPLAINT` default to `MEDIUM`.
- Q: When and how is an IP allocated for an installation ticket? → A: Technician calls idempotent `POST /tickets/:id/allocate-ip` while the `INSTALLATION` ticket is `IN_PROGRESS` (`FREE → RESERVED`). Close binds `customer_id`; CS/Admin cancellation auto-releases to `FREE`.
- Q: Who selects the router for installation close? → A: Technician supplies `routerId` at `complete`; server verifies `ASSIGNED_TO_TECHNICIAN` status and active `TECHNICIAN` custody held by the ticket's technician, then writes `assigned_router_id` and hands off to `CUSTOMER` custody with bare nullable `router_assignments.customer_id`.
- Q: Can `IN_PROGRESS` tickets be reassigned? → A: Yes (`ADMIN`/`CS` via assign/reassign). Ticket returns to `ASSIGNED` for the new technician (`startedAt` cleared), allocated IP stays on the ticket, and both technicians are notified.

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Minimal Customer Stub & Ticket Lifecycle CRUD (Priority: P1)

As CS or Admin, I create minimal subscriber stubs and service tickets, filter/view them, and enforce a strict status transition machine with full audit history.

**Why this priority**: P1 foundational domain entity and lifecycle machine; all downstream dispatch, photo proof, IP allocation, and close workflows depend on it.

**Independent Test**: Create customer stub (`POST /customers`), create tickets with and without explicit priority (`POST /tickets`), verify `TCK-YYYYMMDD-XXXX` numbering, test valid and invalid transitions (`PENDING → ASSIGNED → IN_PROGRESS → COMPLETED | CANCELLED`), verify `403` isolation on `GET /tickets/:id` for other technicians, and verify `ticket_status_history` rows.

**Acceptance Scenarios**:
1. **Given** an authenticated `CS` or `ADMIN`, **When** creating a `TECHNICAL_ISSUE` or `MAINTENANCE` ticket without specifying `priority`, **Then** the ticket is created with status `PENDING` and priority `HIGH` (`INSTALLATION` / `COMPLAINT` default to `MEDIUM`).
2. **Given** a `PENDING` ticket, **When** a technician or admin tries to transition it directly to `COMPLETED` or `IN_PROGRESS`, **Then** the request fails with `400 Bad Request` (no skipped steps).
3. **Given** an `ASSIGNED` ticket assigned to Tech A, **When** Tech B attempts `GET /tickets/:id`, `POST /tickets/:id/start`, or `POST /tickets/:id/complete`, **Then** the request fails with `403 Forbidden`.
4. **Given** an `IN_PROGRESS` or `ASSIGNED` ticket, **When** `CS` or `ADMIN` reassigns it to Tech B, **Then** status is `ASSIGNED` (with `startedAt` cleared if it was `IN_PROGRESS`), `ticket_status_history` records the change, any `assigned_ip_id` stays attached, and pushes are enqueued for both Tech A and Tech B.
5. **Given** a `TECHNICIAN` calling `GET /tickets`, **Then** results are scoped to `assignedTechnicianId === currentUser.userId`.

---

### User Story 2 - Completion Proof Photos & Centralized Installation Guard (Priority: P1)

As a Technician, I upload one or more completion photos via Cloudinary while working on a ticket so installation closures always carry proof of work.

**Why this priority**: P1 contractual invariant (SoW §2.1.12); prevents closing installation work without visual proof.

**Independent Test**: Upload valid JPEG/PNG and invalid (>5 MB or bad MIME) files via `POST /tickets/:id/photos` and assert `INSTALLATION` completion is rejected with `400 PHOTO_REQUIRED_FOR_INSTALLATION` when zero photos exist while non-installation types succeed.

**Acceptance Scenarios**:
1. **Given** an `IN_PROGRESS` `INSTALLATION` ticket with zero `ticket_photos`, **When** the technician calls `POST /tickets/:id/complete`, **Then** the request is rejected with `400 Bad Request` (`PHOTO_REQUIRED_FOR_INSTALLATION`) across all caller paths.
2. **Given** an `IN_PROGRESS` `MAINTENANCE`, `COMPLAINT`, or `TECHNICAL_ISSUE` ticket with zero photos, **When** the technician calls `POST /tickets/:id/complete`, **Then** completion succeeds.
3. **Given** a file > 5 MB or non-JPEG/PNG, **When** calling `POST /tickets/:id/photos`, **Then** `400 Bad Request` is returned and nothing is written to `StorageService`.

---

### User Story 3 - Idempotent IP Allocation & Transactional Installation Close / Cancel (Priority: P1)

As a Technician closing an installation ticket, I reserve a free IP idempotently and close the ticket atomically with router handoff and customer IP binding; if CS cancels, any reserved IP is freed automatically.

**Why this priority**: P1 atomic supply-chain integration; prevents orphaned IP reservations or router custody mismatches across M2b and M3a.

**Independent Test**: Call `POST /tickets/:id/allocate-ip` twice on an `IN_PROGRESS` `INSTALLATION` ticket, verify idempotent `FREE → RESERVED` allocation, complete with a technician-held `SERVICEABLE` router (plus verify rollback if router transition fails), and verify `POST /tickets/:id/cancel` clears `assigned_ip_id = null` and releases the IP to `FREE`.

**Acceptance Scenarios**:
1. **Given** an `IN_PROGRESS` `INSTALLATION` ticket assigned to Tech A and at least one non-archived `FREE` IP, **When** Tech A calls `POST /tickets/:id/allocate-ip` twice, **Then** the first call reserves one IP (`FREE → RESERVED`) and the second returns `{ ticketId, ipAddress, alreadyAllocated: true }` without consuming another IP.
2. **Given** zero non-archived `FREE` IPs, **When** calling `POST /tickets/:id/allocate-ip`, **Then** `409 Conflict` (`IP_POOL_EXHAUSTED`) is returned.
3. **Given** an `IN_PROGRESS` `INSTALLATION` ticket with `>= 1` photo, an allocated IP, and a `SERVICEABLE` `routerId` held by Tech A (`ASSIGNED_TO_TECHNICIAN`), **When** completing the ticket, **Then** in a single DB transaction: ticket → `COMPLETED`, router → `INSTALLED_AT_CUSTOMER` with `CUSTOMER` custody row carrying `router_assignments.customer_id` (bare UUID), and IP `customer_id` is bound (`ip_history` `UPDATE_METADATA`). If router transition fails, the entire transaction rolls back.
4. **Given** a ticket with an allocated IP, **When** `CS` or `ADMIN` cancels it (`POST /tickets/:id/cancel`) with a mandatory reason, **Then** the IP is released back to `FREE` (`ip_history` `RELEASE`), `tickets.assigned_ip_id` is set to `null`, and the released IP is recorded in `ticket_status_history.reason` in the same transaction; router stays in technician custody.
5. **Given** an `ADMIN` calling `PATCH /routers/:id/transition` directly with `status: 'INSTALLED_AT_CUSTOMER'`, `customerId`, and a `SERVICEABLE` router in `ASSIGNED_TO_TECHNICIAN` status, **Then** the router transitions to `INSTALLED_AT_CUSTOMER` with `CUSTOMER` custody.

---

### User Story 4 - Post-Completion Customer Satisfaction Rating (Priority: P2)

As CS or Admin, I record a 1–5 star rating and optional feedback on `COMPLETED` tickets.

**Why this priority**: P2 post-completion quality signal; does not block field operations or supply handoff.

**Independent Test**: Submit `POST /tickets/:id/rating` on `COMPLETED` vs non-completed tickets and as `CS`/`ADMIN` vs `TECHNICIAN`.

**Acceptance Scenarios**:
1. **Given** a `COMPLETED` ticket, **When** `CS` or `ADMIN` submits `{ rating: 5, feedback }` via `POST /tickets/:id/rating`, **Then** the rating is saved.
2. **Given** a `TECHNICIAN` attempting to rate a ticket, **Then** `403 Forbidden` is returned. Given an uncompleted ticket, `400 Bad Request` (`TICKET_NOT_COMPLETED`) is returned.

---

### Edge Cases

- Competing concurrent `POST /tickets/:id/allocate-ip` calls for the same ticket (`FOR UPDATE` row lock returns one IP) or across different tickets (`FOR UPDATE SKIP LOCKED` prevents double allocation).
- Completing an `INSTALLATION` ticket with a physically damaged/non-`SERVICEABLE` router or a router held by a different technician rolls back all ticket, router, and IP updates.
- Reassigning an `IN_PROGRESS` ticket resets status to `ASSIGNED` and clears `startedAt`, preserves `assignedIpId`, and enqueues pushes for both technicians.
- Attempting any transition from `COMPLETED` or `CANCELLED` returns `400 Bad Request`.

---

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST manage minimal `customers` stubs (`id, name, phone, address, gps_lat, gps_lng, status, created_at, updated_at`) without M4 CRM fields (`national_id`, `subscription_plan`, billing).
- **FR-002**: System MUST generate `TCK-YYYYMMDD-XXXX` ticket numbers, apply outage default priorities (`HIGH` for `TECHNICAL_ISSUE`/`MAINTENANCE`, `MEDIUM` for `INSTALLATION`/`COMPLAINT`), and enforce the transition whitelist and RBAC matrix in [m3a-ticket-core-implementation.md](../../docs/contracts/m3a-ticket-core-implementation.md) §5.3 & §9 (including `403` technician isolation on `GET /tickets/:id`). Endpoints rely on global `APP_GUARD` JWT authentication (`#178`, no per-controller auth guard) with `@Roles(...)` RBAC, canonical technician eligibility via `isEligibleTechnician` / `validateActiveTechnician` (`apps/api/src/users/user-eligibility.ts`, `#182`), and explicit Swagger decorators per [phase-3-4-openapi-conventions.md](../../docs/contracts/phase-3-4-openapi-conventions.md) (`#180`).
- **FR-003**: System MUST enforce `>= 1` completion photo for `INSTALLATION` tickets exclusively inside `TicketsService.complete()` and validate `<= 5 MB` JPEG/PNG uploads via `StorageService`.
- **FR-004**: System MUST implement idempotent `POST /tickets/:id/allocate-ip`, atomic close-time `RoutersService.transition()` + `IpService.bindCustomer()`, and cancel-time `IpService.release()` (`assigned_ip_id = null`) per [allocate-ip.md](../../docs/contracts/allocate-ip.md) and [router-transition.md](../../docs/contracts/router-transition.md).
- **FR-005**: System MUST record `1–5` star CS ratings on `COMPLETED` tickets only and emit `ticket_status_history` rows on every status change.

### Key Entities

- **Customer (stub)**: Subscriber location and contact stub (`ACTIVE | INACTIVE | SUSPENDED`), soft-deactivated only.
- **Ticket**: Service work order (`PENDING | ASSIGNED | IN_PROGRESS | COMPLETED | CANCELLED`) with bare indexed `customer_id` UUID (no DB FK until M4a).
- **Ticket Status History & Ticket Photos**: Immutable audit log and completion proof attachments cascading from `tickets`.
- **Router Assignment (`customer_id`)**: Bare nullable customer custody UUID opened on `INSTALLED_AT_CUSTOMER` transition.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of status transitions, photo guards, IP allocations, and close/cancel transactions pass Vitest unit and Supertest E2E specs on the shared in-memory PGLite harness (`#177`) with real Drizzle migrations and zero Docker dependency.
- **SC-002**: Concurrent `allocate-ip` requests never assign the same IP to two tickets or two IPs to one ticket.
- **SC-003**: Any router or IP error during `INSTALLATION` completion leaves `tickets`, `routers`, `router_assignments`, `ip_addresses`, and `ip_history` completely unchanged.

---

## Data Model & Bad Shape Rules

- **Tables owned by M3a:** `customers` (stub only: `id, name, phone, address, gps_lat, gps_lng, status, created_at, updated_at`), `tickets` (`customer_id` bare UUID with index, **no DB FK**), `ticket_status_history`, `ticket_photos`, plus additive bare nullable `router_assignments.customer_id` UUID (no DB FK until M4a).
- **Reject if:** `customers` adds `national_id` or `subscription_plan`; `tickets.customer_id` or `router_assignments.customer_id` has a real DB FK; router/IP updates run outside the close transaction; photo rule is duplicated per endpoint; IP uses any status outside `FREE | RESERVED`; `RoutersService` whitelist is bypassed; `RepositoryService` / `BaseRepository` facade is reintroduced instead of direct Drizzle `@Inject(DRIZZLE)` (epic `#176` / `#189`).
