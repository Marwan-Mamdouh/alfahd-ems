import { describe, it, expect } from "vitest";
import { Role } from "@alfahd/types";
import { NAV_SECTIONS } from "@/components/layout/nav-config";
import { PERMISSIONS } from "@/core/permissions/permissions";
import {
  PROPOSED_PHASE3_NAV_CATALOG,
  getProposedCustomerCapabilities,
  getProposedDispatchSettingsCapabilities,
  getProposedMorningAssignmentCapabilities,
  getProposedTechnicianCapabilities,
  getProposedTicketCapabilities,
  getProposedTrackingCapabilities,
  hasProposedPermission,
} from "../permissions-proposal";
import * as phase3Contracts from "../contracts";
import * as phase3Fixtures from "../fixtures";

describe("Phase 3 Isolation & Proposed Permissions Matrix", () => {
  it("exposes promoted Phase 3 production routes in NAV_SECTIONS and omits preview routes", () => {
    const allHrefs = NAV_SECTIONS.flatMap((section) => section.items.map((item) => item.href));

    expect(allHrefs).toContain("/tickets");
    expect(allHrefs).toContain("/customers");
    expect(allHrefs).toContain("/technicians");
    expect(allHrefs).toContain("/morning-assignment");
    expect(allHrefs).toContain("/live-map");

    expect(allHrefs).not.toContain("/tickets-preview");
    expect(allHrefs).not.toContain("/customers-preview");
    expect(allHrefs).not.toContain("/technicians-preview");
    expect(allHrefs).not.toContain("/morning-assignment-preview");
    expect(allHrefs).not.toContain("/tracking-preview");
  });

  it("promotes Phase 3 permission keys into production PERMISSIONS", () => {
    const keys = Object.keys(PERMISSIONS);
    expect(keys.some((k) => k.startsWith("tickets."))).toBe(true);
    expect(keys.some((k) => k.startsWith("customers."))).toBe(true);
    expect(keys.some((k) => k.startsWith("technicians."))).toBe(true);
    expect(keys.some((k) => k.startsWith("assignments."))).toBe(true);
    expect(keys.some((k) => k.startsWith("tracking."))).toBe(true);
    expect(keys.some((k) => k.startsWith("dispatch.settings."))).toBe(true);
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

  it("derives preliminary customer, tracking, technician, morning-assignment, and admin-only dispatch settings capabilities safely", () => {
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

    expect(getProposedTechnicianCapabilities(Role.CS)).toEqual({
      read: true,
      assignTicket: true,
      redistribute: true,
    });
    expect(getProposedTechnicianCapabilities(Role.WAREHOUSE_STAFF).read).toBe(false);
    expect(getProposedMorningAssignmentCapabilities(Role.CS)).toEqual({
      view: true,
      runBatch: true,
      confirmBatch: true,
      overrideSuggestion: true,
      rejectSuggestion: true,
    });
    expect(getProposedMorningAssignmentCapabilities(Role.TECHNICIAN).view).toBe(false);

    // Admin-only batch schedule settings fail closed for CS, TECHNICIAN, and null
    expect(getProposedDispatchSettingsCapabilities(Role.ADMIN)).toEqual({
      view: true,
      edit: true,
    });
    expect(getProposedDispatchSettingsCapabilities(Role.CS)).toEqual({
      view: false,
      edit: false,
    });
    expect(getProposedDispatchSettingsCapabilities(Role.TECHNICIAN)).toEqual({
      view: false,
      edit: false,
    });
    expect(getProposedDispatchSettingsCapabilities(null)).toEqual({
      view: false,
      edit: false,
    });

    expect(PROPOSED_PHASE3_NAV_CATALOG).toHaveLength(5);
    const trackingNav = PROPOSED_PHASE3_NAV_CATALOG.find((item) => item.milestone === "M3c");
    expect(trackingNav?.previewHref).toBe("/tracking-preview");
    expect(trackingNav?.proposedProductionHref).toBe("/live-map");
  });

  it("keeps M3a assignable technician options separate from M3b operational models", () => {
    expect("TECHNICIAN_CHECKIN_STATES" in phase3Contracts).toBe(true);
    expect("PREVIEW_TECHNICIANS" in phase3Fixtures).toBe(true);
    expect("PREVIEW_ASSIGNABLE_TECHNICIANS" in phase3Fixtures).toBe(true);
    expect("DecideSuggestionInput" in phase3Contracts).toBe(false);
  });
});
