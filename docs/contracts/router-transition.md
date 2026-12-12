# Contract Card: `router-transition` — Router Lifecycle Transitions & Customer Custody

- **Status:** Proposed — ready for WS-P freeze
- **Owner:** WS-B / WS-P
- **Consumers:** M3a (`TicketsService`), M2b (`RoutersModule`), Web dashboard (`apps/web`)
- **Governing docs:** [M2b implementation contract](m2b-supply-implementation.md), [M3a Ticket Core contract](m3a-ticket-core-implementation.md) §7.2–7.3, [PLAN.md](../../PLAN.md) §3 M2b/M3a/§4

## Status transition whitelist

| From                   | Allowed destinations                           |
| ---------------------- | ---------------------------------------------- |
| AVAILABLE              | ASSIGNED_TO_TECHNICIAN                         |
| ASSIGNED_TO_TECHNICIAN | INSTALLED_AT_CUSTOMER, RETURNED, DAMAGED, LOST |
| INSTALLED_AT_CUSTOMER  | RETURNED                                       |
| RETURNED               | AVAILABLE, UNDER_REPAIR, DAMAGED               |
| DAMAGED                | UNDER_REPAIR, DECOMMISSIONED                   |
| UNDER_REPAIR           | AVAILABLE, DECOMMISSIONED                      |
| LOST                   | None                                           |
| DECOMMISSIONED         | None                                           |

The status values are `AVAILABLE`, `ASSIGNED_TO_TECHNICIAN`, `INSTALLED_AT_CUSTOMER`, `RETURNED`, `DAMAGED`, `UNDER_REPAIR`, `LOST`, and `DECOMMISSIONED`. A disallowed transition returns 400. A reason is required for the approved override/status operations but never bypasses this whitelist. Manual assignment is restricted to ADMIN and WAREHOUSE_STAFF; a router that is not AVAILABLE returns 409.

## Atomicity invariants

- Router creation and its initial WAREHOUSE custody row are one transaction.
- A status/holder change releases prior custody and creates a new assignment only when the resulting state requires a holder, in the same transaction as router/stock updates.
- At most one open custody row may exist. Damaged, repair, lost and decommissioned cases have empty custody. Physical condition/location are separate facts; a physically damaged AVAILABLE router may also have no holder. Concurrent attempts must serialize, and failed writes must not leave partial stock, status or custody history.
- The transition operation accepts a caller-owned database transaction (`Db = NodePgDatabase<typeof schema>`) so M3a can include it in ticket closure without independently committing.

## TypeScript Interface & DTO Contract (`RoutersService` & `@alfahd/types`)

```ts
// apps/api/src/modules/routers/routers.service.ts
transition(
  id: string,
  dto: TransitionRouterDto,
  responsibleUserId: string,
  externalTx?: Db,
): Promise<RouterDto>;

// packages/types/src/index.ts — TransitionRouterDto additions for M3a
export interface TransitionRouterDto {
  status: RouterStatus;
  reason: string;
  targetWarehouseId?: string;
  customerId?: string;            // Required when status === 'INSTALLED_AT_CUSTOMER'
  expectedTechnicianId?: string;  // Optional; when supplied (e.g. TicketsService.complete), asserts active TECHNICIAN custody matches
  notes?: string;
}
```

Also update `RouterAssignmentDto` (`packages/types/src/index.ts`) to include `customerId: string | null`, and update `RoutersService.mapToDto()` (`apps/api/src/modules/routers/routers.service.ts`) so `currentHolderId` resolves `custody?.customerId` when `holderType === 'CUSTOMER'`.

## Decisions still open

Holder types remain WAREHOUSE, TECHNICIAN and CUSTOMER. The latest approved empty-custody, physical-condition, location and stock behavior is in the M2b implementation contract. Its §12 lists the remaining technical freeze items, including exact condition values, target validation, interface and error bodies. Do not add AVAILABLE → DAMAGED or simulate an assignment to record warehouse damage.

## M2b customer installation gate

The current M2b operation rejects `ASSIGNED_TO_TECHNICIAN` → `INSTALLED_AT_CUSTOMER` until a customer custody target can be passed and validated. This preserves the technician's custody and avoids creating a customer assignment without an identifiable target. The M3a close-time handoff remains required by the M3a contract; removing this gate requires that integration and its target validation, not merely adding a customer foreign key.

**Amended 2026-12-11 / 2026-12-12 (Phase 3 decisions):**

- `router_assignments` gains a bare nullable `customer_id` UUID (no FK until M4a), added in M3a.
- When `transition()` receives `status: 'INSTALLED_AT_CUSTOMER'` it MUST:
  1. Require a non-empty `dto.customerId` target (`400` otherwise).
  2. Require `router.physicalCondition === 'SERVICEABLE'` (`400` / `409` if damaged/under repair).
  3. Require `router.status === 'ASSIGNED_TO_TECHNICIAN'` with open `TECHNICIAN` custody; if `dto.expectedTechnicianId` is provided, verify `openAssignment.technicianId === dto.expectedTechnicianId` (`403` / `409` otherwise).
  4. Close that technician row (`releasedAt = now()`) and open a `CUSTOMER` custody row carrying `customer_id`, clearing `routers.warehouseId = null`, all inside `externalTx` (or its own transaction when called directly).
- Direct REST calls to `PATCH /routers/:id/transition` with `status: 'INSTALLED_AT_CUSTOMER'` are **allowed for `ADMIN`** (enforcing `dto.customerId`, `SERVICEABLE` physical condition, and application-level customer validation until M4a adds the DB FK). `TicketsService.complete()` calls `RoutersService.transition()` directly inside its shared `tx` with `expectedTechnicianId: ticket.assignedTechnicianId`.
