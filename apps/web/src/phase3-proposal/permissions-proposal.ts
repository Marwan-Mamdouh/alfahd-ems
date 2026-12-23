/**
 * @preliminary Proposed Phase 3 RBAC Permission Matrix & Navigation Blueprint.
 *
 * ISOLATION RULE: This file MUST NOT be imported by `src/core/permissions/permissions.ts`
 * or `src/components/layout/nav-config.ts` until @Marwan-Mamdouh approves the Phase 3
 * route exposure matrix and merges the authoritative backend guards.
 */
import type { Role } from "@alfahd/types";
import type {
  CustomerStubCapabilities,
  DispatchSettingsCapabilities,
  MorningAssignmentCapabilities,
  TechnicianCapabilities,
  TicketCapabilities,
  TrackingCapabilities,
} from "./contracts";

export const PROPOSED_PHASE3_PERMISSIONS = {
  // M3a Tickets (`m3a-ticket-core-implementation.md` §9)
  "tickets.read": ["ADMIN", "CS", "TECHNICIAN"],
  "tickets.create": ["ADMIN", "CS"],
  "tickets.assign": ["ADMIN", "CS"],
  "tickets.start": ["ADMIN", "TECHNICIAN"],
  "tickets.complete": ["ADMIN", "TECHNICIAN"],
  "tickets.cancel": ["ADMIN", "CS"],
  "tickets.photos.upload": ["ADMIN", "TECHNICIAN"],
  "tickets.rate": ["ADMIN", "CS"],

  // M3a Customer Stub
  "customers.read": ["ADMIN", "CS"],
  "customers.create": ["ADMIN", "CS"],
  "customers.edit": ["ADMIN", "CS"],
  "customers.status": ["ADMIN", "CS"],

  // M3c Live Tracking (`ping-schema.md` §1 & §5: ADMIN and CS only)
  "tracking.view": ["ADMIN", "CS"],
  "tracking.route.view": ["ADMIN", "CS"],

  // M3a/M3b Technician Dispatch View
  "technicians.read": ["ADMIN", "CS"],

  // M3b Morning Batch, Intraday & Redistribution (`suggestion-contract.md` §4 & Issue #158)
  "assignments.review": ["ADMIN", "CS"],
  "assignments.run": ["ADMIN", "CS"],
  "assignments.confirm": ["ADMIN", "CS"],
  "assignments.override": ["ADMIN", "CS"],
  "assignments.reject": ["ADMIN", "CS"],
  "assignments.redistribute": ["ADMIN", "CS"],
  "dispatch.settings.read": ["ADMIN"],
  "dispatch.settings.manage": ["ADMIN"],
} as const satisfies Record<string, readonly Role[]>;

export type ProposedPhase3Permission = keyof typeof PROPOSED_PHASE3_PERMISSIONS;

export function hasProposedPermission(
  role: Role | null | undefined,
  permission: ProposedPhase3Permission
): boolean {
  if (!role) return false;
  return PROPOSED_PHASE3_PERMISSIONS[permission].some((allowed) => allowed === role);
}

export function getProposedTicketCapabilities(role?: Role | null): TicketCapabilities {
  return {
    read: hasProposedPermission(role, "tickets.read"),
    create: hasProposedPermission(role, "tickets.create"),
    assign: hasProposedPermission(role, "tickets.assign"),
    start: hasProposedPermission(role, "tickets.start"),
    complete: hasProposedPermission(role, "tickets.complete"),
    cancel: hasProposedPermission(role, "tickets.cancel"),
    uploadPhoto: hasProposedPermission(role, "tickets.photos.upload"),
    rate: hasProposedPermission(role, "tickets.rate"),
  };
}

export function getProposedCustomerCapabilities(role?: Role | null): CustomerStubCapabilities {
  return {
    read: hasProposedPermission(role, "customers.read"),
    create: hasProposedPermission(role, "customers.create"),
    edit: hasProposedPermission(role, "customers.edit"),
    changeStatus: hasProposedPermission(role, "customers.status"),
  };
}

export function getProposedTrackingCapabilities(role?: Role | null): TrackingCapabilities {
  return {
    view: hasProposedPermission(role, "tracking.view"),
    viewActiveTicket: hasProposedPermission(role, "tickets.read"),
    viewTicketRoute: hasProposedPermission(role, "tracking.route.view"),
  };
}

export function getProposedTechnicianCapabilities(role?: Role | null): TechnicianCapabilities {
  return {
    read: hasProposedPermission(role, "technicians.read"),
    assignTicket: hasProposedPermission(role, "tickets.assign"),
    redistribute: hasProposedPermission(role, "assignments.redistribute"),
  };
}

export function getProposedMorningAssignmentCapabilities(
  role?: Role | null
): MorningAssignmentCapabilities {
  return {
    view: hasProposedPermission(role, "assignments.review"),
    runBatch: hasProposedPermission(role, "assignments.run"),
    confirmBatch: hasProposedPermission(role, "assignments.confirm"),
    overrideSuggestion: hasProposedPermission(role, "assignments.override"),
    rejectSuggestion: hasProposedPermission(role, "assignments.reject"),
  };
}

export function getProposedDispatchSettingsCapabilities(
  role?: Role | null
): DispatchSettingsCapabilities {
  return {
    view: hasProposedPermission(role, "dispatch.settings.read"),
    edit: hasProposedPermission(role, "dispatch.settings.manage"),
  };
}

export interface ProposedNavEntry {
  label: string;
  previewHref: string;
  proposedProductionHref: string;
  permission: ProposedPhase3Permission;
  milestone: "M3a" | "M3b" | "M3c";
}

/** Reference catalog of future Phase 3 navigation entries; NOT exposed in production sidebar. */
export const PROPOSED_PHASE3_NAV_CATALOG: readonly ProposedNavEntry[] = [
  {
    label: "التذاكر الميدانية",
    previewHref: "/tickets-preview",
    proposedProductionHref: "/tickets",
    permission: "tickets.read",
    milestone: "M3a",
  },
  {
    label: "العملاء (البيانات الأولية)",
    previewHref: "/customers-preview",
    proposedProductionHref: "/customers",
    permission: "customers.read",
    milestone: "M3a",
  },
  {
    label: "التتبع المباشر للفنيين",
    previewHref: "/tracking-preview",
    proposedProductionHref: "/live-map",
    permission: "tracking.view",
    milestone: "M3c",
  },
  {
    label: "الفنيون والتوزيع",
    previewHref: "/technicians-preview",
    proposedProductionHref: "/technicians",
    permission: "technicians.read",
    milestone: "M3a",
  },
  {
    label: "التوزيع الصباحي المقترح",
    previewHref: "/morning-assignment-preview",
    proposedProductionHref: "/morning-assignment",
    permission: "assignments.review",
    milestone: "M3b",
  },
];
