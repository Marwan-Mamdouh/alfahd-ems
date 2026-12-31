import type { Role } from "@alfahd/types";
import type {
  AttendanceCapabilities,
  EmployeeCapabilities,
  InventoryCapabilities,
  IpCapabilities,
  ProductCapabilities,
  RouterCapabilities,
  WarehouseCapabilities,
} from "@/phase2-handoff/interfaces";

import type {
  CustomerStubCapabilities,
  DispatchSettingsCapabilities,
  MorningAssignmentCapabilities,
  TechnicianCapabilities,
  TicketCapabilities,
  TrackingCapabilities,
} from "@/phase3-proposal/contracts";

/**
 * Approved Phase 2 (A2) and Phase 3 (M3a/M3b/M3c) action-level UI permission matrix.
 * Mirrors backend `@Roles(...)` guards; backend guards remain authoritative.
 */
export const PERMISSIONS = {
  "dashboard.view": ["ADMIN"],

  "employees.read": ["ADMIN"],
  "employees.lookup": ["ADMIN", "WAREHOUSE_STAFF"],
  "employees.create": ["ADMIN"],
  "employees.edit": ["ADMIN"],
  "employees.status": ["ADMIN"],
  "employees.photo": ["ADMIN"],

  "attendance.read": ["ADMIN"],
  "attendance.override": ["ADMIN"],
  "attendance.report": ["ADMIN"],

  "warehouses.read": ["ADMIN", "WAREHOUSE_STAFF", "CS"],
  "warehouses.create": ["ADMIN"],
  "warehouses.edit": ["ADMIN"],
  "warehouses.deactivate": ["ADMIN"],

  "products.read": ["ADMIN", "WAREHOUSE_STAFF", "CS", "TECHNICIAN"],
  "products.create": ["ADMIN", "WAREHOUSE_STAFF"],
  "products.edit": ["ADMIN", "WAREHOUSE_STAFF"],
  "products.deactivate": ["ADMIN"],
  "products.reactivate": ["ADMIN"],

  "inventory.read": ["ADMIN", "WAREHOUSE_STAFF", "CS"],
  "inventory.move": ["ADMIN", "WAREHOUSE_STAFF"],
  "inventory.adjust": ["ADMIN"],
  "inventory.history": ["ADMIN", "WAREHOUSE_STAFF"],

  "routers.read": ["ADMIN", "WAREHOUSE_STAFF", "CS", "TECHNICIAN"],
  "routers.create": ["ADMIN", "WAREHOUSE_STAFF"],
  "routers.assign": ["ADMIN", "WAREHOUSE_STAFF"],
  "routers.transition": ["ADMIN", "WAREHOUSE_STAFF"],
  "routers.condition": ["ADMIN", "WAREHOUSE_STAFF"],
  "routers.history": ["ADMIN", "WAREHOUSE_STAFF"],
  "routers.export": ["ADMIN"],

  "ips.read": ["ADMIN", "TECHNICIAN"],
  "ips.create": ["ADMIN"],
  "ips.edit": ["ADMIN"],
  "ips.reserve": ["ADMIN"],
  "ips.archive": ["ADMIN"],
  "ips.history": ["ADMIN"],
  "ips.import": ["ADMIN"],

  "tickets.read": ["ADMIN", "CS", "TECHNICIAN"],
  "tickets.create": ["ADMIN", "CS"],
  "tickets.assign": ["ADMIN", "CS"],
  "tickets.start": ["ADMIN", "TECHNICIAN"],
  "tickets.complete": ["ADMIN", "TECHNICIAN"],
  "tickets.cancel": ["ADMIN", "CS"],
  "tickets.photos.upload": ["ADMIN", "TECHNICIAN"],
  "tickets.rate": ["ADMIN", "CS"],

  "customers.read": ["ADMIN", "CS"],
  "customers.create": ["ADMIN", "CS"],
  "customers.edit": ["ADMIN", "CS"],
  "customers.status": ["ADMIN", "CS"],

  "tracking.view": ["ADMIN", "CS"],
  "tracking.route.view": ["ADMIN", "CS"],

  "technicians.read": ["ADMIN", "CS"],

  "assignments.review": ["ADMIN", "CS"],
  "assignments.run": ["ADMIN", "CS"],
  "assignments.confirm": ["ADMIN", "CS"],
  "assignments.override": ["ADMIN", "CS"],
  "assignments.reject": ["ADMIN", "CS"],
  "assignments.redistribute": ["ADMIN", "CS"],
  "dispatch.settings.read": ["ADMIN"],
  "dispatch.settings.edit": ["ADMIN"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function hasPermission(role: Role | null | undefined, permission: Permission): boolean {
  if (!role) return false;

  return PERMISSIONS[permission].some((allowedRole) => allowedRole === role);
}

export function hasAnyPermission(
  role: Role | null | undefined,
  permissions: readonly Permission[]
): boolean {
  if (!role || permissions.length === 0) return false;

  return permissions.some((permission) => hasPermission(role, permission));
}

export function hasAllPermissions(
  role: Role | null | undefined,
  permissions: readonly Permission[]
): boolean {
  if (!role || permissions.length === 0) return false;

  return permissions.every((permission) => hasPermission(role, permission));
}

export function getEmployeeCapabilities(role?: Role | null): EmployeeCapabilities {
  return {
    create: hasPermission(role, "employees.create"),
    edit: hasPermission(role, "employees.edit"),
    changeStatus: hasPermission(role, "employees.status"),
    uploadPhoto: hasPermission(role, "employees.photo"),
  };
}

export function getAttendanceCapabilities(role?: Role | null): AttendanceCapabilities {
  return {
    view: hasPermission(role, "attendance.read"),
    override: hasPermission(role, "attendance.override"),
    export: hasPermission(role, "attendance.report"),
  };
}

export function getWarehouseCapabilities(role?: Role | null): WarehouseCapabilities {
  return {
    create: hasPermission(role, "warehouses.create"),
    edit: hasPermission(role, "warehouses.edit"),
    deactivate: hasPermission(role, "warehouses.deactivate"),
  };
}

export function getProductCapabilities(role?: Role | null): ProductCapabilities {
  return {
    create: hasPermission(role, "products.create"),
    edit: hasPermission(role, "products.edit"),
    deactivate: hasPermission(role, "products.deactivate"),
    reactivate: hasPermission(role, "products.reactivate"),
  };
}

export function getInventoryCapabilities(role?: Role | null): InventoryCapabilities {
  return {
    read: hasPermission(role, "inventory.read"),
    move: hasPermission(role, "inventory.move"),
    adjust: hasPermission(role, "inventory.adjust"),
    history: hasPermission(role, "inventory.history"),
  };
}

export function getRouterCapabilities(role?: Role | null): RouterCapabilities {
  return {
    create: hasPermission(role, "routers.create"),
    assign: hasPermission(role, "routers.assign"),
    transition: hasPermission(role, "routers.transition"),
    condition: hasPermission(role, "routers.condition"),
    history: hasPermission(role, "routers.history"),
    export: hasPermission(role, "routers.export"),
  };
}

export function getIpCapabilities(role?: Role | null): IpCapabilities {
  return {
    read: hasPermission(role, "ips.read"),
    create: hasPermission(role, "ips.create"),
    edit: hasPermission(role, "ips.edit"),
    reserve: hasPermission(role, "ips.reserve"),
    archive: hasPermission(role, "ips.archive"),
    history: hasPermission(role, "ips.history"),
    import: hasPermission(role, "ips.import"),
  };
}

export function getTicketCapabilities(role?: Role | null): TicketCapabilities {
  return {
    read: hasPermission(role, "tickets.read"),
    create: hasPermission(role, "tickets.create"),
    assign: hasPermission(role, "tickets.assign"),
    start: hasPermission(role, "tickets.start"),
    complete: hasPermission(role, "tickets.complete"),
    cancel: hasPermission(role, "tickets.cancel"),
    uploadPhoto: hasPermission(role, "tickets.photos.upload"),
    rate: hasPermission(role, "tickets.rate"),
  };
}

export function getCustomerCapabilities(role?: Role | null): CustomerStubCapabilities {
  return {
    read: hasPermission(role, "customers.read"),
    create: hasPermission(role, "customers.create"),
    edit: hasPermission(role, "customers.edit"),
    changeStatus: hasPermission(role, "customers.status"),
  };
}

export function getTrackingCapabilities(role?: Role | null): TrackingCapabilities {
  return {
    view: hasPermission(role, "tracking.view"),
    viewActiveTicket: hasPermission(role, "tickets.read"),
    viewTicketRoute: hasPermission(role, "tracking.route.view"),
  };
}

export function getTechnicianCapabilities(role?: Role | null): TechnicianCapabilities {
  return {
    read: hasPermission(role, "technicians.read"),
    assignTicket: hasPermission(role, "tickets.assign"),
    redistribute: hasPermission(role, "assignments.redistribute"),
  };
}

export function getMorningAssignmentCapabilities(
  role?: Role | null
): MorningAssignmentCapabilities {
  return {
    view: hasPermission(role, "assignments.review"),
    runBatch: hasPermission(role, "assignments.run"),
    confirmBatch: hasPermission(role, "assignments.confirm"),
    overrideSuggestion: hasPermission(role, "assignments.override"),
    rejectSuggestion: hasPermission(role, "assignments.reject"),
  };
}

export function getDispatchSettingsCapabilities(
  role?: Role | null
): DispatchSettingsCapabilities {
  return {
    view: hasPermission(role, "dispatch.settings.read"),
    edit: hasPermission(role, "dispatch.settings.edit"),
  };
}

export function getModuleCapabilities(role?: Role | null) {
  return {
    employees: getEmployeeCapabilities(role),
    attendance: getAttendanceCapabilities(role),
    warehouses: getWarehouseCapabilities(role),
    products: getProductCapabilities(role),
    inventory: getInventoryCapabilities(role),
    routers: getRouterCapabilities(role),
    ips: getIpCapabilities(role),
    tickets: getTicketCapabilities(role),
    customers: getCustomerCapabilities(role),
    tracking: getTrackingCapabilities(role),
    technicians: getTechnicianCapabilities(role),
    morningAssignment: getMorningAssignmentCapabilities(role),
    dispatchSettings: getDispatchSettingsCapabilities(role),
  };
}
