# Alfahd EMS domain language

## Supply chain

**Product/SKU**:
A catalog definition shared by equivalent items; it is not an individual physical router.
_Avoid_: Router asset when referring to the catalog definition.

**Router asset**:
One physical router identified by its unique serial number and linked to a product/SKU.
_Avoid_: Stock quantity as a synonym for a device.

**Lifecycle status**:
A router's position in the assignment, installation and return lifecycle; it is distinct from the device's physical condition.
_Avoid_: Condition as a synonym for lifecycle.

**Physical condition**:
The router's serviceability, damage or repair condition, independently of its lifecycle status.
_Avoid_: AVAILABLE as a guarantee of serviceability.

**Custody**:
The current responsible warehouse, technician or customer, if any; empty custody does not mean the physical location is unknown.
_Avoid_: Physical location as a synonym for custody.

**Physical location**:
Where a router is physically recorded, including a warehouse or an external repair location for damaged/repair devices.
_Avoid_: Current holder as a synonym for physical location.

**Usable router stock**:
Routers that are AVAILABLE in lifecycle, serviceable in condition and physically in a warehouse.
_Avoid_: All warehouse routers when referring to usable quantity.

**Existing-stock registration**:
Identifying by serial a physical unit already included in opening stock, rather than receiving another unit.
_Avoid_: New receipt for a unit already counted.

## IP management

**FREE IP**:
An individual IPv4 address that is not reserved; archived records are not available for allocation.
_Avoid_: AVAILABLE as the IP status name.

**RESERVED IP**:
An individual IPv4 address already in use or allocated and unavailable to another allocation.
_Avoid_: Pending approval as the meaning of RESERVED.

**IP allocation**:
Automatic selection and reservation of one **FREE IP** for an installation ticket on technician request, idempotent per ticket and auto-released by **CS** or Admin on ticket cancellation, without a human approval queue.
_Avoid_: Approval request for this automatic operation, installation IP allocation.

## Ticketing and dispatch

**Customer**:
The external subscriber who receives service at a physical location; not a **CS** employee.
_Avoid_: CS as a synonym for the subscriber.

**Customer deactivation**:
Ending a **Customer**'s service: allowed only once none of their tickets are still open. Their **RESERVED IP** goes back to being a **FREE IP**, and an installed router stays in that **Customer**'s **Custody** until the warehouse gets it back.
_Avoid_: Deleting a customer, hardware return (deactivation does not move a router).

**CS**:
The internal Customer Service employee who creates, reviews, assigns and cancels tickets.
_Avoid_: Customer as a synonym for the employee.

**Morning batch**:
The scheduled daily run that proposes technician **assignment suggestions** for pending tickets so that no technician carries more than needed; it proposes only and notifies nobody.
_Avoid_: Auto-assignment.

**Assignment suggestion**:
A proposed pairing of one pending ticket with one **eligible technician** that takes effect only when **CS** confirms it.
_Avoid_: Assignment as a synonym for an unconfirmed suggestion.

**Intraday suggestion**:
An **assignment suggestion** for a ticket created during work hours, naming the nearest **eligible technician** by live location.
_Avoid_: Auto-assign.

**Eligible technician**:

- _Morning batch eligibility:_ an `ACTIVE` technician (not `ON_LEAVE` or `INACTIVE`) under the daily ticket cap with a valid `assignedWarehouseId` and warehouse GPS coordinates (missing warehouse excludes the technician like `ON_LEAVE`); check-in is not required because the batch runs while technicians are at warehouses before check-in.
- _Intraday / redistribution eligibility:_ an `ACTIVE` technician who has an active check-in today, is under the daily ticket cap, and has a valid `assignedWarehouseId` and warehouse GPS coordinates.
  _Avoid_: Any technician as a synonym for an eligible one.

**Installation equity**:
Fairly distributing installation tickets across **eligible technicians** based on each technician's cumulative `COMPLETED` installations in the current calendar month (equal weight per installation). Bonus/payroll calculation is out of scope; only assignment equity and auditable monthly counts are in scope.
_Avoid_: Equal daily ticket count alone when installation bonuses depend on monthly installation counts.

**Redistribution**:
The bulk **assignment suggestion** flow triggered when **CS** or Admin marks an active technician `ON_LEAVE` or unavailable during the day, proposing checked-in **eligible technician** replacements for their open tickets (`ASSIGNED` / `IN_PROGRESS`) for **CS** confirmation.
_Avoid_: Silent auto-reassignment without CS confirmation.
