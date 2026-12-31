# M4b CRM Implementation Contract

- **Recorded:** 2026-12-20
- **Updated & Frozen:** 2026-12-31
- **Status:** Frozen — Phase 4 planning
- **Owner:** WS-C / Backend feature owner (review & OpenAPI freeze: WS-P)
- **Consumers:** Web dashboard (`apps/web` CRM & Leaflet map picker), M4b Reports & Dashboard, M5 Mobile client (read-only customer info on ticket detail)
- **Prerequisites:** [`m4a-reconciliation-implementation.md`](m4a-reconciliation-implementation.md) constraint migration merged on `master`
- **Governing docs:** [`PLAN.md`](../../PLAN.md) §1 (Constitution), §3 M4b; [`GLOSSARY.md`](../../GLOSSARY.md); [`m3a-ticket-core-implementation.md`](m3a-ticket-core-implementation.md); [`phase-3-4-openapi-conventions.md`](phase-3-4-openapi-conventions.md)

---

## 1. Cross-Phase Clarifications & Locked Decisions

| Topic | Earlier Wording (`PLAN.md` / SRS) | Locked M4b Contract Rule |
| :--- | :--- | :--- |
| IP status on customer deactivation | `PLAN.md` M4b mentions releasing IP to `AVAILABLE` | **Superseded by M2b/M3a `IP_STATUSES = ['FREE', 'RESERVED']`.** Deactivating a customer releases every `RESERVED` IP bound to `customer.id` back to **`FREE`** (with `customer_id = null`) and records an `ip_history` row (`action: 'RELEASE'`). |
| Customer deactivation with open tickets / installed routers | Unspecified in `PLAN.md` / SRS | **Per [`GLOSSARY.md`](../../GLOSSARY.md):** (1) If the customer has any open ticket (`PENDING`, `ASSIGNED`, `IN_PROGRESS`), reject deactivation with **`409 Conflict`** — CS must cancel or complete them first. (2) Installed routers (`INSTALLED_AT_CUSTOMER`) do **not** block deactivation; keep them in `INSTALLED_AT_CUSTOMER` **Custody** (never silently mutate physical hardware custody) and return/log `installedRoutersToRetrieve` for warehouse retrieval. |
| Customer GPS requirement | SRS FR-CRM-01 treated GPS as optional | **Required for `ACTIVE` customers.** Enforced in API validation **and** at the DB level via M4a's `customers_active_requires_gps` check constraint. Web primary capture: Leaflet + OpenStreetMap map picker (no Google Maps). Secondary: WhatsApp/Google Maps location-link parsing. |
| Subscription plan (OI-08) | Ambiguous CRM plan field | **Plain label only** (`varchar(100)`, nullable). No pricing, invoicing, contracts, or bandwidth enforcement. |
| Hard deletes | Not allowed | Soft status transitions only (`ACTIVE`, `INACTIVE`, `SUSPENDED`). `INACTIVE` releases reserved IPs; rows are never deleted. |

---

## 2. Shared Types (`packages/types/src/index.ts`)

Keep runtime-light (`no` Nest/Drizzle/Node imports) and derive enums from existing `CUSTOMER_STATUSES = ['ACTIVE', 'INACTIVE', 'SUSPENDED'] as const`.

```ts
export interface CustomerDto {
  id: string;
  name: string;
  phone: string;
  address: string;
  nationalId: string | null;
  subscriptionPlan: string | null;
  gpsLat: number | null;
  gpsLng: number | null;
  status: CustomerStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerAssignedIpDto {
  id: string;
  address: string;
  status: IpStatus;
}

export interface CustomerInstalledRouterDto {
  id: string;
  serialNumber: string;
  productId: string;
  status: RouterStatus;
  assignedAt: string;
}

export interface CustomerTicketCountsDto {
  total: number;
  pending: number;
  assigned: number;
  inProgress: number;
  completed: number;
  cancelled: number;
}

export interface CustomerDetailDto extends CustomerDto {
  averageRating: number | null;
  ratedTicketCount: number;
  activeIpAddresses: CustomerAssignedIpDto[];
  installedRouters: CustomerInstalledRouterDto[];
  ticketCounts: CustomerTicketCountsDto;
}

export interface CreateCustomerDto {
  name: string;
  phone: string;
  address: string;
  nationalId?: string | null;
  subscriptionPlan?: string | null;
  gpsLat?: number;
  gpsLng?: number;
  locationLink?: string;
}

export interface UpdateCustomerDto {
  name?: string;
  phone?: string;
  address?: string;
  nationalId?: string | null;
  subscriptionPlan?: string | null;
  gpsLat?: number | null;
  gpsLng?: number | null;
  locationLink?: string;
}

export interface UpdateCustomerStatusDto {
  status: CustomerStatus;
  reason: string;
}

export interface UpdateCustomerStatusResponseDto extends CustomerDto {
  releasedIpIds: string[];
  installedRoutersToRetrieve: CustomerInstalledRouterDto[];
}

export interface CustomerListQueryDto {
  q?: string;
  status?: CustomerStatus;
  subscriptionPlan?: string;
  page?: number;
  pageSize?: number;
}

export interface ParseLocationLinkDto {
  link: string;
}

export interface ParsedCoordinatesDto {
  gpsLat: number;
  gpsLng: number;
}
```

---

## 3. Endpoints (`CustomersController`, base `/customers`) & RBAC

All routes require `@ApiBearerAuth()`. Only `ADMIN` and `CS` may access CRM mutation/list endpoints; `TECHNICIAN` and `WAREHOUSE_STAFF` receive `403` (technicians view customer info read-only via ticket detail endpoints).

| Method | Path | Roles | Status Codes | Behavior |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/customers` | `ADMIN`, `CS` | `201`, `400`, `409` | Creates `ACTIVE` customer. Requires either valid `(gpsLat, gpsLng)` or a parseable `locationLink` (`400` if missing/invalid). Duplicate non-null `nationalId` → `409`. |
| `GET` | `/customers` | `ADMIN`, `CS` | `200`, `400` | Paginated list. Filters: `status`, `subscriptionPlan`, and unified `q` search across `name`, `phone`, `national_id`, and currently assigned `ip_addresses.address` (`host(address)` text match via `EXISTS` / `LEFT JOIN`). Parameterized Drizzle queries only. |
| `GET` | `/customers/:id` | `ADMIN`, `CS` | `200`, `404` | Returns `CustomerDetailDto`: profile + computed `averageRating` (`AVG(tickets.customer_rating)` across `COMPLETED` tickets with non-null rating, rounded to 2 decimals; `null` if `0` rated tickets) + `activeIpAddresses` + `installedRouters` + `ticketCounts`. |
| `PATCH` | `/customers/:id` | `ADMIN`, `CS` | `200`, `400`, `404`, `409` | Updates profile fields and/or coordinates (directly or via `locationLink`). Rejects setting `gpsLat` or `gpsLng` to `null` while `status === 'ACTIVE'` (`400`). Duplicate `nationalId` → `409`. |
| `PATCH` | `/customers/:id/status` | `ADMIN`, `CS` | `200`, `400`, `404`, `409` | Requires non-empty `reason`. Transitioning to **`INACTIVE`** checks for open tickets (`409 Conflict` if any `PENDING`, `ASSIGNED`, or `IN_PROGRESS` ticket exists), then runs in a **single DB transaction (`tx`)** that sets `customers.status = 'INACTIVE'`, releases all `RESERVED` IPs where `customer_id = customer.id` to `FREE`, preserves `INSTALLED_AT_CUSTOMER` router custody, and returns `UpdateCustomerStatusResponseDto` including `releasedIpIds` and `installedRoutersToRetrieve` (see §3.1). Reactivating (`INACTIVE`/`SUSPENDED` → `ACTIVE`) requires non-null `gpsLat` and `gpsLng` (`400` otherwise). |
| `GET` | `/customers/:id/tickets` | `ADMIN`, `CS` | `200`, `404` | Paginated ticket history for the customer ordered by `createdAt DESC`, filterable by `status` and `type`. |
| `POST` | `/customers/parse-location-link` | `ADMIN`, `CS` | `200`, `400` | Stateless coordinate parser for WhatsApp/Google Maps links (see §3.2). |

### 3.1 Atomic IP Release on Customer Deactivation (`tx` seam)

When `PATCH /customers/:id/status` transitions a customer to `INACTIVE`:

1. Inside `db.transaction(async (tx) => { ... })`, check `tickets` for any row where `customer_id = customerId` and `status IN ('PENDING', 'ASSIGNED', 'IN_PROGRESS')`. If one or more exist, throw `409 Conflict` (list the open count/IDs in the error message) — CS must cancel or complete them before deactivation.
2. Lock/update the customer row (`customers.status = 'INACTIVE'`).
3. Call `IpService` using the caller-owned `tx` to find every `ip_addresses` row where `customer_id = customerId AND status = 'RESERVED'`.
4. For each such IP, inside the **same `tx`**:
   - Update `ip_addresses`: `status = 'FREE'`, `customer_id = null`, `updated_at = now()`.
   - Insert `ip_history`: `ipId`, `fromStatus: 'RESERVED'`, `toStatus: 'FREE'`, `action: 'RELEASE'`, `reason: 'Customer deactivated: ' + reason`, `metadataBefore`, `metadataAfter`, `actorId`.
5. Query active `router_assignments` (`holder_type = 'CUSTOMER'`, `customer_id = customerId`, `released_at IS NULL`) joined with `routers` to populate `installedRoutersToRetrieve`. **Do not** modify `routers` or `router_assignments` — physical hardware custody remains `INSTALLED_AT_CUSTOMER` until the warehouse retrieves the device.
6. Return `UpdateCustomerStatusResponseDto` (`releasedIpIds`, `installedRoutersToRetrieve`) and log for auditability.
7. If any IP release or history insert fails, the entire transaction rolls back — the customer remains in their previous status.

### 3.2 WhatsApp / Google Maps Location Link Parser (SSRF-Safe)

`parseLocationLink(link)` runs purely in memory (no outbound HTTP fetches to arbitrary user-supplied URLs):

- Supported formats:
  - `https://maps.google.com/?q=<lat>,<lng>` / `https://www.google.com/maps?q=<lat>,<lng>`
  - `https://www.google.com/maps/search/?api=1&query=<lat>,<lng>`
  - `https://www.google.com/maps/place/.../@<lat>,<lng>,...`
  - `geo:<lat>,<lng>`
- Validation: `lat ∈ [-90, 90]`, `lng ∈ [-180, 180]`, finite numbers only.
- Shortened redirect links (e.g. `maps.app.goo.gl/...`) are rejected with a clear `400` instructing CS to paste the expanded URL or pick the point on the Leaflet map — never perform blind server-side `fetch()` on untrusted URLs (prevents SSRF).

---

## 4. Persistence, OpenAPI & Testing

- **Direct Drizzle (epic #176):** `CustomersService` owns all Drizzle queries directly. Do not introduce repository wrappers or global facades.
- **OpenAPI conventions:** Annotate every controller handler and DTO with `@ApiBearerAuth()`, `@ApiOperation()`, `@ApiExtraModels()` + `{ data: { $ref } }` envelope, explicit `nullable: true` on union fields, and shared `@alfahd/types` enum tuples per [`phase-3-4-openapi-conventions.md`](phase-3-4-openapi-conventions.md).
- **Tests:** Vitest unit + PGLite E2E specs verifying:
  - Create/update GPS enforcement for `ACTIVE` customers (including DB check constraint rejection).
  - Unified search across `name`, `phone`, `nationalId`, and assigned IP address (`FREE` released IPs no longer match).
  - `averageRating` ignores unrated and non-`COMPLETED` tickets; returns `null` when none.
  - Deactivation rejects with `409 Conflict` when open tickets (`PENDING`, `ASSIGNED`, `IN_PROGRESS`) exist.
  - Deactivation succeeds when only terminal tickets exist, releases all `RESERVED` IPs to `FREE`, writes `ip_history` (`action: 'RELEASE'`), keeps installed routers in `INSTALLED_AT_CUSTOMER` custody and returns them in `installedRoutersToRetrieve`, and rolls back atomically on injected failure.
  - Location-link parser accepts valid formats, rejects out-of-bounds coordinates and unsupported/short URLs without making network calls.
- **No external dependencies:** All unit and E2E tests run on the PGLite harness (#177).

---

## 5. Bad Shape — Reject If

- GPS is made optional for `ACTIVE` customers "to match the SRS".
- Customer deactivation is allowed while open tickets (`PENDING`, `ASSIGNED`, `IN_PROGRESS`) still exist.
- Customer deactivation silently mutates `routers` or closes `router_assignments` for `INSTALLED_AT_CUSTOMER` devices.
- Customer deactivation sets `status = 'INACTIVE'` without releasing bound `RESERVED` IPs in the **same transaction**, or releases them to a non-existent `AVAILABLE` status instead of `FREE`.
- Search uses string interpolation / raw SQL concatenation (SQL injection risk) instead of parameterized Drizzle queries.
- Location-link parsing performs unvalidated server-side HTTP fetches (SSRF risk).
- Billing, invoice, payment, or contract entities are added to M4b CRM.
- Phase 2's frozen `docs/contracts/phase-2-openapi.json` is modified.
