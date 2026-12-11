# Contract Card: `allocate-ip` — Technician Installation IP Allocation

- **Status:** Proposed — ready for WS-P freeze
- **Owner:** WS-C / WS-P
- **Consumers:** M3a (`TicketsService`), M5 mobile (`apps/mobile`), Web dashboard (`apps/web`)
- **Governing docs:** [m2b-supply-implementation.md](m2b-supply-implementation.md) §7, [m3a-ticket-core-implementation.md](m3a-ticket-core-implementation.md) §7.1, [GLOSSARY.md](../../GLOSSARY.md)

---

## 1. Purpose

Replaces human IP approval queues with automatic, atomic, per-ticket IPv4 reservation by the assigned technician once work on an installation ticket is underway, while preserving `FREE | RESERVED` as the only IP statuses.

## 2. Endpoint Contract

- **Method & Path:** `POST /tickets/:id/allocate-ip`
- **Auth & RBAC:** `JwtAuthGuard` + `RolesGuard`, allowed roles: `TECHNICIAN` only.
- **Request Body:** Empty (`{}` optional).

### Preconditions (evaluated atomically inside a DB transaction)

1. Ticket exists (`404` if missing).
2. `ticket.type === 'INSTALLATION'` (`400 TICKET_TYPE_NOT_ELIGIBLE` otherwise).
3. `ticket.status === 'IN_PROGRESS'` (`400 TICKET_NOT_IN_PROGRESS` otherwise).
4. `ticket.assignedTechnicianId === currentUser.userId` (`403 FORBIDDEN_TICKET_ACCESS` otherwise).

### Idempotency & Allocation Algorithm

Inside `this.repo.transaction(async (tx) => ...)`:
1. Lock the ticket row (`FOR UPDATE`).
2. If `ticket.assignedIpId` is already non-null:
   - Fetch that `ip_addresses` row and return `200 OK` with `{ ipAddress: IpAddressDto, alreadyAllocated: true }` without consuming another address or writing duplicate `ip_history`.
3. Otherwise select one candidate IP:
   - `WHERE status = 'FREE' AND is_archived = false`
   - `ORDER BY address ASC` (deterministic)
   - `LIMIT 1 FOR UPDATE SKIP LOCKED`
4. If no row is returned → throw `409 Conflict` with error code `IP_POOL_EXHAUSTED`.
5. Update `ip_addresses`: `status = 'RESERVED'`, `updatedAt = now()`.
6. Update `tickets`: `assignedIpId = ip.id`, `updatedAt = now()`.
7. Insert `ip_history`: `fromStatus = 'FREE'`, `toStatus = 'RESERVED'`, `action = 'RESERVE'`, `actorId = currentUser.userId`, `reason = 'Allocated for ticket <ticketNumber>'`, `metadataAfter = { ticketId, ticketNumber }`.
8. Return `200 OK` (`ResponseInterceptor` wraps in `{ data: ... }`):

```ts
export interface AllocateTicketIpResponseDto {
  ticketId: string;
  ipAddress: IpAddressDto;
  alreadyAllocated: boolean;
}
```

## 3. Lifecycle Seams (`IpService` with caller-owned `tx`)

- `allocateForTicket(ticketId: string, ticketNumber: string, actorId: string, tx: DbTx): Promise<AllocateTicketIpResponseDto>`
- `bindCustomer(ipId: string, customerId: string, ticketNumber: string, actorId: string, tx: DbTx): Promise<IpAddressDto>`
  - Called inside `TicketsService.complete()` in the same `tx` as ticket completion and router handoff.
  - Verifies `ip.status === 'RESERVED'` and sets `ip_addresses.customerId = customerId`; appends `ip_history` (`action: 'UPDATE_METADATA'`, `fromStatus: 'RESERVED'`, `toStatus: 'RESERVED'`, `reason: 'Bound to customer on ticket <ticketNumber>'`).
- `release(ipId: string, reason: string, actorId: string, tx?: DbTx): Promise<IpAddressDto>`
  - Called automatically inside `TicketsService.cancel()` when `CS` or `ADMIN` cancels a ticket that has `assignedIpId != null`, in the same `tx`.
  - Sets `status = 'FREE'`, `customerId = null`, clears `tickets.assignedIpId` (or leaves historical reference? Ticket keeps `assignedIpId` cleared or retains? Note: clearing `assignedIpId` on ticket or keeping it? Wait — `tickets.assigned_ip_id` references `ip_addresses.id`; clearing or keeping? Let's keep `tickets.assignedIpId` null on cancel release or note it in `ticket_status_history` reason so the IP cannot look active on a cancelled ticket).
  - Writes `ip_history` (`fromStatus: 'RESERVED'`, `toStatus: 'FREE'`, `action: 'RELEASE'`).

## 4. Invariants

- Technicians can **never** release an IP (`POST /ip-addresses/:id/release` remains `ADMIN` only).
- Competing requests for the **same** ticket cannot allocate two IPs (ticket row `FOR UPDATE`).
- Competing requests for **different** tickets cannot allocate the same IP (`FOR UPDATE SKIP LOCKED`).
- Reassigning an `IN_PROGRESS` ticket preserves `tickets.assignedIpId` for the new technician.
