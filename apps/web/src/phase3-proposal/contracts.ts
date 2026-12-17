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
  redistribute: boolean;
}

// ─── M3b Morning Batch, Intraday & Redistribution (`suggestion-contract.md`) ──

/** Frozen `AssignmentBatchType` enum values (`suggestion-contract.md` §1). */
export const ASSIGNMENT_BATCH_TYPES = ["MORNING", "INTRADAY", "REDISTRIBUTION"] as const;
export type AssignmentBatchType = (typeof ASSIGNMENT_BATCH_TYPES)[number];

/** Frozen `AssignmentBatchStatus` enum values (`suggestion-contract.md` §1). */
export const ASSIGNMENT_BATCH_STATUSES = ["DRAFT", "PARTIAL", "COMPLETED"] as const;
export type AssignmentBatchStatus = (typeof ASSIGNMENT_BATCH_STATUSES)[number];

/** Frozen `AssignmentSuggestionStatus` enum values (`suggestion-contract.md` §1). */
export const ASSIGNMENT_SUGGESTION_STATUSES = [
  "PROPOSED",
  "CONFIRMED",
  "REJECTED",
  "SUPERSEDED",
] as const;
export type AssignmentSuggestionStatus = (typeof ASSIGNMENT_SUGGESTION_STATUSES)[number];

/** Frozen `TechnicianBatchSnapshotDto` (`suggestion-contract.md` §2). */
export interface TechnicianBatchSnapshot {
  monthlyCompletedInstalls: number;
  activeLoadAtRun: number;
  warehouseId: string | null;
}

/** Frozen `AssignmentSuggestionScoreDetailsDto` (`suggestion-contract.md` §2). */
export interface AssignmentSuggestionScoreDetails {
  rule: string;
  monthlyInstalls: number;
  activeLoad: number;
  distanceKm: number | null;
  warehouseFallback: boolean;
}

/** Frozen `AssignmentSuggestionDto` with optional hydrated `ticket` for UI context. */
export interface AssignmentSuggestionItem {
  id: string;
  batchId: string;
  ticketId: string;
  ticketNumber?: string;
  ticketType?: TicketType;
  ticketPriority?: TicketPriority;
  /** Optional hydrated ticket context supplied by container/preview (never fabricated). */
  ticket?: TicketRow;
  suggestedTechnicianId: string;
  suggestedTechnicianName?: string | null;
  confirmedTechnicianId: string | null;
  confirmedTechnicianName?: string | null;
  status: AssignmentSuggestionStatus;
  scoreDetails: AssignmentSuggestionScoreDetails;
  overrideReason: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
}

/** Frozen `AssignmentBatchDto` (`suggestion-contract.md` §2). */
export interface MorningAssignmentBatch {
  id: string;
  type: AssignmentBatchType;
  status: AssignmentBatchStatus;
  runDate: string;
  triggeredBy: string | null;
  triggeredByName?: string | null;
  technicianSnapshots: Record<string, TechnicianBatchSnapshot>;
  unplacedTicketIds: readonly string[];
  /** Optional supplied ticket details matching `unplacedTicketIds` (never fabricated). */
  unplacedTickets?: readonly TicketRow[];
  suggestions: readonly AssignmentSuggestionItem[];
  createdAt: string;
  updatedAt: string;
}

export interface OverrideSuggestionInput {
  suggestionId: string;
  overrideTechnicianId: string;
  overrideReason: string;
}

export interface DecideSuggestionInput {
  decision: "CONFIRMED" | "REJECTED";
  overrideTechnicianId?: string;
  overrideReason?: string;
}

/** Frozen `MorningBatchSettingsDto` (`suggestion-contract.md` §2). */
export interface MorningBatchSettings {
  enabled: boolean;
  /** `HH:mm` in `Africa/Cairo`. */
  cronTime: string;
  /** `0 = Sun .. 6 = Sat`. */
  weekdays: number[];
  dailyCap: number;
  loadPenaltyKm: number;
}

/** Frozen `UpdateMorningBatchSettingsDto` (`suggestion-contract.md` §4). */
export interface UpdateMorningBatchSettingsInput extends MorningBatchSettings {
  reason: string;
}

/** Frozen `RedistributionPreviewResponseDto` with optional supplied ticket context. */
export interface RedistributionPreviewModel {
  sourceTechnicianId: string;
  sourceTechnicianName?: string | null;
  batch: MorningAssignmentBatch;
  affectedTickets?: readonly TicketRow[];
}

export interface MorningAssignmentCapabilities {
  view: boolean;
  runBatch: boolean;
  confirmBatch: boolean;
  overrideSuggestion: boolean;
  rejectSuggestion: boolean;
}

export interface DispatchSettingsCapabilities {
  view: boolean;
  edit: boolean;
}

export type Phase3ProposalRole = Role;
