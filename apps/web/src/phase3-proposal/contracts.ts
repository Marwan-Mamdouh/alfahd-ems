/**
 * @preliminary Phase 3 Frontend Preliminary Data Contracts.
 *
 * Derived strictly from `PLAN.md` and `docs/contracts/m3a-ticket-core-implementation.md`.
 * These interfaces are NOT authoritative backend API contracts and MUST stay isolated
 * from `@alfahd/types` and production `src/core/api/*` until @Marwan-Mamdouh freezes
 * the Phase 3 OpenAPI snapshots and contract cards (`ping-schema`, `push-payload`).
 */
import type {
  CustomerStatus,
  IpStatus,
  Role,
  RouterStatus,
  TicketPriority,
  TicketStatus,
  TicketType,
  UserStatus,
} from "@alfahd/types";
import type {
  ActionState,
  HistoricalPerson,
  ListProps,
  Mutation,
  Page,
  Remote,
} from "@/phase2-handoff/interfaces";

export type { ActionState, HistoricalPerson, ListProps, Mutation, Page, Remote };

// ─── M3a Customer Stub (Strictly Stub-Only; M4 CRM fields prohibited) ──────────

/**
 * @preliminary M3a Customer Stub row.
 * Prohibited M4 fields: `nationalId`, `subscriptionPlan`, billing/contract fields.
 */
export interface CustomerStubRow {
  id: string;
  name: string;
  phone: string;
  address: string;
  gpsLat: number | null;
  gpsLng: number | null;
  status: CustomerStatus;
  createdAt: string;
  updatedAt: string;
  /** Unresolved: whether M3a customer list returns active ticket counts inline. */
  openTicketsCount?: number;
}

export interface CustomerStubFilter {
  search?: string;
  status?: CustomerStatus;
}

export interface CustomerStubFormValues {
  name: string;
  phone: string;
  address: string;
  gpsLat?: number | null;
  gpsLng?: number | null;
  status: CustomerStatus;
}

export interface CustomerStubCapabilities {
  read: boolean;
  create: boolean;
  edit: boolean;
  changeStatus: boolean;
}

// ─── M3a Ticket Core ──────────────────────────────────────────────────────────

/** @preliminary Completion photo record (`ticket_photos`). */
export interface TicketPhotoItem {
  id: string;
  ticketId: string;
  photoUrl: string;
  mimeType: string | null;
  sizeBytes: number | null;
  uploadedBy: HistoricalPerson;
  createdAt: string;
}

/** @preliminary Immutable audit record (`ticket_status_history`). */
export interface TicketStatusHistoryItem {
  id: string;
  ticketId: string;
  fromStatus: TicketStatus;
  toStatus: TicketStatus;
  changedBy: HistoricalPerson;
  reason: string | null;
  createdAt: string;
}

/**
 * @preliminary Ticket-to-IPv4 extension summary (reuses Phase 2 IpStatus).
 * Unresolved: whether IP is pre-selected on creation/assignment or auto-reserved on close.
 */
export interface TicketIpSummary {
  id: string;
  address: string;
  status: IpStatus;
  isArchived: boolean;
  notes?: string | null;
}

/** @preliminary Ticket-to-Router summary (read-only view inside ticket detail). */
export interface TicketRouterSummary {
  id: string;
  serialNumber: string;
  productName: string;
  status: RouterStatus;
}

/** @preliminary Core ticket view model (`tickets`). */
export interface TicketRow {
  id: string;
  ticketNumber: string;
  customerId: string;
  customer: Pick<
    CustomerStubRow,
    "id" | "name" | "phone" | "address" | "gpsLat" | "gpsLng" | "status"
  >;
  type: TicketType;
  priority: TicketPriority;
  status: TicketStatus;
  description: string;
  assignedTechnician: HistoricalPerson | null;
  assignedRouter: TicketRouterSummary | null;
  assignedIp: TicketIpSummary | null;
  assignedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  cancelledBy: HistoricalPerson | null;
  customerRating: number | null;
  ratingFeedback: string | null;
  ratedBy: HistoricalPerson | null;
  ratedAt: string | null;
  createdBy: HistoricalPerson;
  createdAt: string;
  updatedAt: string;
  photosCount: number;
}

export interface TicketDetailModel extends TicketRow {
  photos: readonly TicketPhotoItem[];
  history: readonly TicketStatusHistoryItem[];
}

export interface TicketFilter {
  search?: string;
  status?: TicketStatus;
  type?: TicketType;
  priority?: TicketPriority;
  assignedTechnicianId?: string;
  customerId?: string;
  from?: string;
  to?: string;
}

/** @preliminary Client form values for `POST /tickets`. */
export interface CreateTicketFormValues {
  customerId: string;
  type: TicketType;
  priority: TicketPriority;
  description: string;
  /** Unresolved: whether router/IP can be linked at creation or only during assignment/close. */
  assignedRouterId?: string;
  assignedIpId?: string;
}

export interface AssignTicketInput {
  technicianId: string;
  notes?: string;
}

export interface CancelTicketInput {
  reason: string;
}

export interface RateTicketInput {
  rating: number;
  feedback?: string;
}

export interface TicketCapabilities {
  read: boolean;
  create: boolean;
  assign: boolean;
  start: boolean;
  complete: boolean;
  cancel: boolean;
  uploadPhoto: boolean;
  rate: boolean;
}

// ─── Technician Operations (M3a/M3b Dispatch View) ────────────────────────────

/** @preliminary Documented attendance check-in state only (no invented scoring). */
export const TECHNICIAN_CHECKIN_STATES = [
  "CHECKED_IN",
  "CHECKED_OUT",
  "NOT_CHECKED_IN",
  "UNKNOWN",
] as const;

export type TechnicianCheckInState = (typeof TECHNICIAN_CHECKIN_STATES)[number];

/**
 * @preliminary Technician operational summary for dispatch/ticket views.
 * Availability strictly reflects `UserStatus` (`ACTIVE | ON_LEAVE | INACTIVE`) and
 * documented attendance check-in state—no invented workload formulas.
 */
export interface TechnicianOperationRow {
  id: string;
  name: string;
  photoUrl: string | null;
  status: UserStatus;
  assignedWarehouseId: string | null;
  assignedWarehouseName: string | null;
  checkInState: TechnicianCheckInState;
  lastCheckInAt: string | null;
  /** Read-only count supplied by backend; frontend never computes capacity rules. */
  assignedTicketsCount: number;
  inProgressTicketNumber: string | null;
}

export interface TechnicianDetailModel extends TechnicianOperationRow {
  assignedTickets: readonly TicketRow[];
}

export interface TechnicianFilter {
  search?: string;
  status?: UserStatus;
  warehouseId?: string;
}

export interface TechnicianCapabilities {
  read: boolean;
  assignTicket: boolean;
}

// ─── M3b Morning Batch Assignment (Proposal Only; No Algorithm) ──────────────

/** @preliminary Proposed suggestion item status before CS confirmation. */
export const SUGGESTION_ITEM_STATUSES = [
  "SUGGESTED",
  "MODIFIED",
  "UNPLACEABLE",
  "CONFIRMED",
] as const;

export type SuggestionItemStatus = (typeof SUGGESTION_ITEM_STATUSES)[number];

/** @preliminary Single proposed ticket-to-technician suggestion from M3b backend. */
export interface MorningAssignmentSuggestionItem {
  id: string;
  ticket: TicketRow;
  suggestedTechnician: HistoricalPerson | null;
  suggestionStatus: SuggestionItemStatus;
  /** Unresolved: backend reason when a ticket stays PENDING / unplaceable. */
  unplaceableReason: string | null;
  /** Unresolved: display-only hint from backend balancing metric (never calculated in UI). */
  distanceHintLabel?: string | null;
}

/** @preliminary Daily batch envelope for CS review (`PLAN.md` §3 M3b). */
export interface MorningAssignmentBatch {
  batchId: string;
  targetDate: string;
  generatedAt: string;
  /** Provisional schedule label per OI-05. */
  scheduleLabel: string;
  isConfirmed: boolean;
  confirmedAt: string | null;
  confirmedBy: HistoricalPerson | null;
  suggestions: readonly MorningAssignmentSuggestionItem[];
}

export interface MorningAssignmentCapabilities {
  view: boolean;
  confirmBatch: boolean;
  overrideSuggestion: boolean;
}

// ─── M3c Live Tracking (Structure Only; Isolated from WebSocket/Polling) ──────

/** @preliminary Live connection/location availability states (`PLAN.md` §3 M3c). */
export const TRACKING_AVAILABILITY_STATES = ["ONLINE", "OFFLINE", "LOCATION_UNAVAILABLE"] as const;

export type TrackingAvailabilityState = (typeof TRACKING_AVAILABILITY_STATES)[number];

/** @preliminary Live map technician marker payload (`PLAN.md` §3 M3c DoD). */
export interface LiveTechnicianMarker {
  technicianId: string;
  name: string;
  photoUrl: string | null;
  availability: TrackingAvailabilityState;
  isCheckedIn: boolean;
  lat: number | null;
  lng: number | null;
  lastUpdatedAt: string | null;
  activeTicket: {
    id: string;
    ticketNumber: string;
    customerName: string;
    customerAddress: string;
  } | null;
}

export interface TrackingFilter {
  search?: string;
  availability?: TrackingAvailabilityState | "ALL";
}

export type Phase3ProposalRole = Role;
