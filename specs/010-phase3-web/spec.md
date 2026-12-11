# Feature Specification: Phase 3 Web Dashboard UI (Tickets, Batch Dispatch & Live Map)

**Feature Directory**: `specs/010-phase3-web`  
**Stream & Wave**: `WS-E` (Bahaa for prop-driven UI components; Ahmed/Marwan for API containers & hooks) · Wave 4 (Tickets) & Wave 5 (Batch, Settings, Live Map)  
**Created**: 2026-12-11  
**Status**: Approved (Locked by `PLAN.md` §1, §6a + `docs/contracts/phase-2-handoff.md` working agreement)  
**Source of Truth**: `PLAN.md` §1 (Leaflet + OSM, shadcn `base-nova` on `@base-ui/react`); `docs/contracts/phase-2-handoff.md` (UI/container split); `docs/contracts/m3a-ticket-core-implementation.md`; `docs/contracts/suggestion-contract.md`; `docs/contracts/ping-schema.md`

---

## Clarifications

### Session 2026-12-11
- Q: Which UI library primitives and map stack are allowed? → A: Existing shadcn `base-nova` (`@base-ui/react`, zero `@radix-ui/*`) and `Leaflet.js` + OpenStreetMap (zero Google Maps).
- Q: How is web ownership divided? → A: Per `phase-2-handoff.md`, Bahaa owns prop-driven components, forms, interaction states, RTL/responsive styling; backend owners (Ahmed/Marwan) wire API clients, TanStack Query / state containers, Socket.io client hook, and RBAC visibility.

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Tickets Operations Console (`M3a` UI) (Priority: P1)

As CS or Admin, I create customer stubs and tickets, filter tickets, view ticket status history and completion photo gallery, manually assign/reassign technicians, cancel with a reason, and submit post-completion 1–5 star ratings.

**Acceptance Scenarios**:
1. **Given** CS creating a ticket, **When** selecting type `TECHNICAL_ISSUE` or `MAINTENANCE`, **Then** the form defaults priority to `HIGH` (editable before submit) and maps customer stubs cleanly.
2. **Given** a `COMPLETED` ticket viewed by CS/Admin, **Then** the rating widget allows submitting 1–5 stars + feedback; it is hidden/disabled for non-completed tickets and for `TECHNICIAN` role.
3. **Given** a ticket detail page, **Then** it renders status timeline (`ticket_status_history`), assigned router/IP (read-only), and completion `ticket_photos` gallery with preview.

---

### User Story 2 - Morning Batch Review, Redistribution & Settings UI (`M3b` UI) (Priority: P1)

As CS, I review morning batch, intraday, and technician-redistribution suggestions side by side with technician monthly installation counts and loads, confirm or override with a reason, and as Admin I configure morning batch run time and weekdays.

**Acceptance Scenarios**:
1. **Given** a generated morning batch, **Then** CS sees each suggested `(ticket -> technician)` pairing with score details (`monthlyInstalls`, `activeLoad`, `distanceKm`), plus the `unplacedTicketIds` list (e.g. missing customer GPS) for manual handling, and can confirm all, override individual rows (with mandatory reason), or reject.
2. **Given** CS marking a technician `ON_LEAVE` or clicking "Redistribute Open Tickets", **Then** the redistribution preview modal displays their `ASSIGNED`/`IN_PROGRESS` tickets and proposed checked-in replacements for confirmation.
3. **Given** an `ADMIN` opening Dispatch Settings, **Then** they can toggle `enabled`, pick `cronTime`, toggle active weekdays, adjust `dailyCap` and `loadPenaltyKm`, and save with an audit reason; `CS` sees read-only or hidden settings.

---

### User Story 3 - Leaflet Live Technician Map & Route History (`M3c` UI) (Priority: P1)

As CS or Admin, I watch checked-in technicians in real time on an OpenStreetMap Leaflet map showing online/offline status and active tickets, and inspect any ticket's recorded GPS route trail.

**Acceptance Scenarios**:
1. **Given** CS/Admin opening `/live-map`, **Then** the container fetches `GET /tracking/live` and subscribes to Socket.io `/tracking` `live-map:update` events, rendering distinct online vs offline markers with technician name, active ticket link, and `lastUpdatedAt`.
2. **Given** CS/Admin opening a ticket's route tab, **Then** Leaflet plots the polyline from `GET /tracking/tickets/:id/route` over OpenStreetMap tiles.

---

## Bad Shape — Reject If

- `@radix-ui/*` packages or Google Maps added anywhere in `apps/web`.
- Prop-driven UI components calling `/api/*` directly instead of receiving `LoadState` / callbacks from containers.
- Client-side UI hiding treated as RBAC without server-side guards.
- Auto-confirm timer added to batch review UI.
