import { describe, it, expect } from "vitest";
import { Role } from "@alfahd/types";
import {
  PERMISSIONS,
  getAttendanceCapabilities,
  getEmployeeCapabilities,
  getInventoryCapabilities,
  getIpCapabilities,
  getModuleCapabilities,
  getProductCapabilities,
  getRouterCapabilities,
  getWarehouseCapabilities,
  hasAllPermissions,
  hasAnyPermission,
  hasPermission,
  type Permission,
} from "../permissions";

const ALL_ROLES = [Role.ADMIN, Role.WAREHOUSE_STAFF, Role.CS, Role.TECHNICIAN] as const;

describe("Permissions Matrix - Phase 2 A2 Action-Level Permissions (#88)", () => {
  it("removes broad *.manage and excluded permission keys", () => {
    const keys = Object.keys(PERMISSIONS);
    expect(keys.some((k) => k.endsWith(".manage"))).toBe(false);
    expect(keys).not.toContain("tickets.view");
    expect(keys).not.toContain("customers.view");
    expect(keys).not.toContain("technicians.view");
    expect(keys).not.toContain("reports.view");
    expect(keys).not.toContain("settings.manage");
  });

  it("enforces exact A2 and Phase 3 permission matrix across all 4 roles and undefined/null", () => {
    const expected: Record<Permission, readonly Role[]> = {
      "dashboard.view": [Role.ADMIN],
      "employees.read": [Role.ADMIN],
      "employees.lookup": [Role.ADMIN, Role.WAREHOUSE_STAFF],
      "employees.create": [Role.ADMIN],
      "employees.edit": [Role.ADMIN],
      "employees.status": [Role.ADMIN],
      "employees.photo": [Role.ADMIN],
      "attendance.read": [Role.ADMIN],
      "attendance.override": [Role.ADMIN],
      "attendance.report": [Role.ADMIN],
      "warehouses.read": [Role.ADMIN, Role.WAREHOUSE_STAFF, Role.CS],
      "warehouses.create": [Role.ADMIN],
      "warehouses.edit": [Role.ADMIN],
      "warehouses.deactivate": [Role.ADMIN],
      "products.read": [Role.ADMIN, Role.WAREHOUSE_STAFF, Role.CS, Role.TECHNICIAN],
      "products.create": [Role.ADMIN, Role.WAREHOUSE_STAFF],
      "products.edit": [Role.ADMIN, Role.WAREHOUSE_STAFF],
      "products.deactivate": [Role.ADMIN],
      "products.reactivate": [Role.ADMIN],
      "inventory.read": [Role.ADMIN, Role.WAREHOUSE_STAFF, Role.CS],
      "inventory.move": [Role.ADMIN, Role.WAREHOUSE_STAFF],
      "inventory.adjust": [Role.ADMIN],
      "inventory.history": [Role.ADMIN, Role.WAREHOUSE_STAFF],
      "routers.read": [Role.ADMIN, Role.WAREHOUSE_STAFF, Role.CS, Role.TECHNICIAN],
      "routers.create": [Role.ADMIN, Role.WAREHOUSE_STAFF],
      "routers.assign": [Role.ADMIN, Role.WAREHOUSE_STAFF],
      "routers.transition": [Role.ADMIN, Role.WAREHOUSE_STAFF],
      "routers.condition": [Role.ADMIN, Role.WAREHOUSE_STAFF],
      "routers.history": [Role.ADMIN, Role.WAREHOUSE_STAFF],
      "routers.export": [Role.ADMIN],
      "ips.read": [Role.ADMIN, Role.TECHNICIAN],
      "ips.create": [Role.ADMIN],
      "ips.edit": [Role.ADMIN],
      "ips.reserve": [Role.ADMIN],
      "ips.archive": [Role.ADMIN],
      "ips.history": [Role.ADMIN],
      "ips.import": [Role.ADMIN],
      "tickets.read": [Role.ADMIN, Role.CS, Role.TECHNICIAN],
      "tickets.create": [Role.ADMIN, Role.CS],
      "tickets.assign": [Role.ADMIN, Role.CS],
      "tickets.start": [Role.ADMIN, Role.TECHNICIAN],
      "tickets.complete": [Role.ADMIN, Role.TECHNICIAN],
      "tickets.cancel": [Role.ADMIN, Role.CS],
      "tickets.photos.upload": [Role.ADMIN, Role.TECHNICIAN],
      "tickets.rate": [Role.ADMIN, Role.CS],
      "customers.read": [Role.ADMIN, Role.CS],
      "customers.create": [Role.ADMIN, Role.CS],
      "customers.edit": [Role.ADMIN, Role.CS],
      "customers.status": [Role.ADMIN, Role.CS],
      "tracking.view": [Role.ADMIN, Role.CS],
      "tracking.route.view": [Role.ADMIN, Role.CS],
      "technicians.read": [Role.ADMIN, Role.CS],
      "assignments.review": [Role.ADMIN, Role.CS],
      "assignments.run": [Role.ADMIN, Role.CS],
      "assignments.confirm": [Role.ADMIN, Role.CS],
      "assignments.override": [Role.ADMIN, Role.CS],
      "assignments.reject": [Role.ADMIN, Role.CS],
      "assignments.redistribute": [Role.ADMIN, Role.CS],
      "dispatch.settings.read": [Role.ADMIN],
      "dispatch.settings.edit": [Role.ADMIN],
    };

    for (const [permission, allowedRoles] of Object.entries(expected) as [
      Permission,
      readonly Role[],
    ][]) {
      for (const role of ALL_ROLES) {
        expect(hasPermission(role, permission)).toBe(allowedRoles.includes(role));
      }
      expect(hasPermission(undefined, permission)).toBe(false);
      expect(hasPermission(null, permission)).toBe(false);
    }
  });

  it("supports hasAnyPermission and hasAllPermissions", () => {
    expect(hasAnyPermission(Role.TECHNICIAN, ["dashboard.view", "ips.read"])).toBe(true);
    expect(hasAnyPermission(Role.CS, ["dashboard.view", "ips.read"])).toBe(false);
    expect(hasAnyPermission(Role.ADMIN, [])).toBe(false);
    expect(hasAnyPermission(undefined, ["ips.read"])).toBe(false);

    expect(hasAllPermissions(Role.WAREHOUSE_STAFF, ["warehouses.read", "inventory.move"])).toBe(
      true
    );
    expect(hasAllPermissions(Role.WAREHOUSE_STAFF, ["warehouses.read", "inventory.adjust"])).toBe(
      false
    );
    expect(hasAllPermissions(Role.ADMIN, [])).toBe(false);
    expect(hasAllPermissions(null, ["warehouses.read"])).toBe(false);
  });

  it("builds accurate action-level capabilities for ADMIN, WAREHOUSE_STAFF, CS, TECHNICIAN, and unauthenticated", () => {
    expect(getEmployeeCapabilities(Role.ADMIN)).toEqual({
      create: true,
      edit: true,
      changeStatus: true,
      uploadPhoto: true,
    });
    expect(getEmployeeCapabilities(Role.WAREHOUSE_STAFF)).toEqual({
      create: false,
      edit: false,
      changeStatus: false,
      uploadPhoto: false,
    });

    expect(getAttendanceCapabilities(Role.ADMIN)).toEqual({
      view: true,
      override: true,
      export: true,
    });
    expect(getAttendanceCapabilities(Role.CS)).toEqual({
      view: false,
      override: false,
      export: false,
    });

    expect(getWarehouseCapabilities(Role.ADMIN)).toEqual({
      create: true,
      edit: true,
      deactivate: true,
    });
    expect(getWarehouseCapabilities(Role.WAREHOUSE_STAFF)).toEqual({
      create: false,
      edit: false,
      deactivate: false,
    });

    expect(getProductCapabilities(Role.WAREHOUSE_STAFF)).toEqual({
      create: true,
      edit: true,
      deactivate: false,
      reactivate: false,
    });
    expect(getProductCapabilities(Role.ADMIN)).toEqual({
      create: true,
      edit: true,
      deactivate: true,
      reactivate: true,
    });

    expect(getInventoryCapabilities(Role.CS)).toEqual({
      read: true,
      move: false,
      adjust: false,
      history: false,
    });
    expect(getInventoryCapabilities(Role.WAREHOUSE_STAFF)).toEqual({
      read: true,
      move: true,
      adjust: false,
      history: true,
    });
    expect(getInventoryCapabilities(Role.TECHNICIAN)).toEqual({
      read: false,
      move: false,
      adjust: false,
      history: false,
    });

    expect(getRouterCapabilities(Role.WAREHOUSE_STAFF)).toEqual({
      create: true,
      assign: true,
      transition: true,
      condition: true,
      history: true,
      export: false,
    });
    expect(getRouterCapabilities(Role.CS)).toEqual({
      create: false,
      assign: false,
      transition: false,
      condition: false,
      history: false,
      export: false,
    });

    expect(getIpCapabilities(Role.TECHNICIAN)).toEqual({
      read: true,
      create: false,
      edit: false,
      reserve: false,
      archive: false,
      history: false,
      import: false,
    });
    expect(getIpCapabilities(Role.CS)).toEqual({
      read: false,
      create: false,
      edit: false,
      reserve: false,
      archive: false,
      history: false,
      import: false,
    });

    const combined = getModuleCapabilities(undefined);
    expect(combined.ips.read).toBe(false);
    expect(combined.employees.create).toBe(false);
    expect(combined.warehouses.create).toBe(false);
    expect(combined.products.create).toBe(false);
    expect(combined.inventory.read).toBe(false);
    expect(combined.routers.create).toBe(false);
    expect(combined.attendance.view).toBe(false);
  });
});
