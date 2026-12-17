import { describe, it, expect } from "vitest";
import { Role } from "@alfahd/types";
import { NAV_SECTIONS } from "@/components/layout/nav-config";
import { PERMISSIONS } from "@/core/permissions/permissions";
import {
  PROPOSED_PHASE3_NAV_CATALOG,
  getProposedCustomerCapabilities,
  getProposedTicketCapabilities,
  getProposedTrackingCapabilities,
  hasProposedPermission,
} from "../permissions-proposal";

describe("Phase 3 Isolation & Proposed Permissions Matrix", () => {
  it("keeps production NAV_SECTIONS free of incomplete Phase 3 routes", () => {
    const allHrefs = NAV_SECTIONS.flatMap((section) => section.items.map((item) => item.href));

    expect(allHrefs).not.toContain("/tickets");
    expect(allHrefs).not.toContain("/tickets-preview");
    expect(allHrefs).not.toContain("/customers");
    expect(allHrefs).not.toContain("/customers-preview");
    expect(allHrefs).not.toContain("/technicians");
    expect(allHrefs).not.toContain("/technicians-preview");
    expect(allHrefs).not.toContain("/morning-assignment");
    expect(allHrefs).not.toContain("/morning-assignment-preview");
    expect(allHrefs).not.toContain("/tracking");
    expect(allHrefs).not.toContain("/tracking-preview");
  });

  it("keeps production PERMISSIONS free of unapproved Phase 3 keys", () => {
    const keys = Object.keys(PERMISSIONS);
    expect(keys.some((k) => k.startsWith("tickets."))).toBe(false);
    expect(keys.some((k) => k.startsWith("customers."))).toBe(false);
    expect(keys.some((k) => k.startsWith("technicians."))).toBe(false);
    expect(keys.some((k) => k.startsWith("assignments."))).toBe(false);
    expect(keys.some((k) => k.startsWith("tracking."))).toBe(false);
  });

  it("derives preliminary ticket capabilities aligned with M3a §9 RBAC", () => {
    expect(getProposedTicketCapabilities(Role.ADMIN)).toEqual({
      read: true,
      create: true,
      assign: true,
      start: true,
      complete: true,
      cancel: true,
      uploadPhoto: true,
      rate: true,
    });

    expect(getProposedTicketCapabilities(Role.CS)).toEqual({
      read: true,
      create: true,
      assign: true,
      start: false,
      complete: false,
      cancel: true,
      uploadPhoto: false,
      rate: true,
    });

    expect(getProposedTicketCapabilities(Role.TECHNICIAN)).toEqual({
      read: true,
      create: false,
      assign: false,
      start: true,
      complete: true,
      cancel: false,
      uploadPhoto: true,
      rate: false,
    });

    expect(getProposedTicketCapabilities(Role.WAREHOUSE_STAFF)).toEqual({
      read: false,
      create: false,
      assign: false,
      start: false,
      complete: false,
      cancel: false,
      uploadPhoto: false,
      rate: false,
    });

    expect(hasProposedPermission(null, "tickets.read")).toBe(false);
  });

  it("derives preliminary customer and tracking capabilities safely (fail-closed for non-ADMIN/CS)", () => {
    expect(getProposedCustomerCapabilities(Role.CS).create).toBe(true);
    expect(getProposedCustomerCapabilities(Role.TECHNICIAN).read).toBe(false);
    expect(hasProposedPermission(Role.CS, "tracking.view")).toBe(true);
    expect(hasProposedPermission(Role.TECHNICIAN, "tracking.view")).toBe(false);

    expect(getProposedTrackingCapabilities(Role.ADMIN)).toEqual({
      view: true,
      viewActiveTicket: true,
      viewTicketRoute: true,
    });
    expect(getProposedTrackingCapabilities(Role.CS)).toEqual({
      view: true,
      viewActiveTicket: true,
      viewTicketRoute: true,
    });
    expect(getProposedTrackingCapabilities(Role.TECHNICIAN)).toEqual({
      view: false,
      viewActiveTicket: true,
      viewTicketRoute: false,
    });
    expect(getProposedTrackingCapabilities(null)).toEqual({
      view: false,
      viewActiveTicket: false,
      viewTicketRoute: false,
    });

    expect(PROPOSED_PHASE3_NAV_CATALOG).toHaveLength(3);
  });
});
