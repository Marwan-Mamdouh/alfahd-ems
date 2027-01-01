/**
 * Phase 3 M3a Frontend View Models & Re-exports of Frozen `@alfahd/types` DTOs.
 *
 * Wire DTOs (`CustomerDto`, `TicketDto`, `CreateTicketDto`, `AssignTicketDto`,
 * `CancelTicketDto`, `SubmitTicketRatingDto`, etc.) are consumed directly from
 * `@alfahd/types` (frozen on `master` per Epic #176 / M3a contract).
 * Only presentation-specific view models and seam types live in this file.
 */
import type {
  AssignTicketDto,
  AssignmentBatchDto,
  AssignmentBatchStatus,
  AssignmentBatchType,
  AssignmentSuggestionDto,
  AssignmentSuggestionScoreDetailsDto,
  AssignmentSuggestionStatus,
  BatchSuggestionDecisionDto,
  CancelTicketDto,
  CompleteTicketDto,
  ConfirmAssignmentBatchDto,
  CreateCustomerDto,
  CreateTicketDto,
  CustomerDto,
  CustomerStatus,
  DecideAssignmentSuggestionDto,
  IpStatus,
  LiveTechnicianLocationDto,
  MorningBatchSettingsDto,
  QueryAssignmentBatchesDto,
  QueryCustomersDto,
  QueryTicketsDto,
  RedistributionPreviewResponseDto,
  Role,
  RouterStatus,
  SubmitTicketRatingDto,
  TechnicianBatchSnapshotDto,
  TicketDto,
  TicketPhotoDto,
  TicketPriority,
  TicketRoutePointDto,
  TicketStatus,
  TicketStatusHistoryDto,
  TicketType,
  UpdateCustomerDto,
  UpdateMorningBatchSettingsDto,
  UserStatus,
} from "@alfahd/types";
import {
  ASSIGNMENT_BATCH_STATUSES,
  ASSIGNMENT_BATCH_TYPES,
  ASSIGNMENT_SUGGESTION_STATUSES,
  AssignmentBatchStatus as AssignmentBatchStatusEnum,
  AssignmentBatchType as AssignmentBatchTypeEnum,
  AssignmentSuggestionStatus as AssignmentSuggestionStatusEnum,
} from "@alfahd/types";
import type {
  ActionState,
  HistoricalPerson,
  ListProps,
  Mutation,
  Page,
  Remote,
} from "@/phase2-handoff/interfaces";

export {
  ASSIGNMENT_BATCH_STATUSES,
  ASSIGNMENT_BATCH_TYPES,
  ASSIGNMENT_SUGGESTION_STATUSES,
  AssignmentBatchStatusEnum as AssignmentBatchStatusValue,
  AssignmentBatchTypeEnum as AssignmentBatchTypeValue,
  AssignmentSuggestionStatusEnum as AssignmentSuggestionStatusValue,
};

export type {
  ActionState,
  AssignTicketDto,
  AssignmentBatchDto,
  AssignmentBatchStatus,
  AssignmentBatchType,
  AssignmentSuggestionDto,
  AssignmentSuggestionScoreDetailsDto,
  AssignmentSuggestionStatus,
  BatchSuggestionDecisionDto,
  CancelTicketDto,
  CompleteTicketDto,
  ConfirmAssignmentBatchDto,
  CreateCustomerDto,
  CreateTicketDto,
  CustomerDto,
  DecideAssignmentSuggestionDto,
  HistoricalPerson,
  LiveTechnicianLocationDto,
  ListProps,
  MorningBatchSettingsDto,
  Mutation,
  Page,
  QueryAssignmentBatchesDto,
  QueryCustomersDto,
  QueryTicketsDto,
  RedistributionPreviewResponseDto,
  Remote,
  SubmitTicketRatingDto,
  TechnicianBatchSnapshotDto,
  TicketDto,
  TicketPhotoDto,
  TicketRoutePointDto,
  TicketStatusHistoryDto,
  UpdateCustomerDto,
  UpdateMorningBatchSettingsDto,
};

// ─── M3a Customer Stub (Strictly Stub-Only; M4 CRM fields prohibited) ──────────

/**
 * Presentation view model extending the frozen M3a `CustomerDto`.
 * Prohibited M4 fields: `nationalId`, `subscriptionPlan`, billing/contract fields.
 */
export interface CustomerStubRow extends CustomerDto {
  /** Optional presentation count supplied when available by parent container. */
  openTicketsCount?: number;
}

export type CustomerStubFilter = Pick<QueryCustomersDto, "search" | "status">;

export interface CustomerStubFormValues extends Omit<CreateCustomerDto, "gpsLat" | "gpsLng"> {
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

// ─── M3a Ticket Core (Presentation View Models over Frozen M3a DTOs) ──────────

/** Presentation photo item (`ticket_photos`) with resolved/unresolved actor. */
export interface TicketPhotoItem extends Omit<
  TicketPhotoDto,
  "storageKey" | "uploadedBy" | "uploadedByName"
> {
  uploadedBy: HistoricalPerson;
}

/** Presentation immutable audit record (`ticket_status_history`). */
export interface TicketStatusHistoryItem extends Omit<
  TicketStatusHistoryDto,
  "changedBy" | "changedByName"
> {
  changedBy: HistoricalPerson;
}

/** Ticket-to-IPv4 extension summary (reuses Phase 2 `IpStatus`). */
export interface TicketIpSummary {
  id: string;
  address: string;
  status?: IpStatus;
  isArchived?: boolean;
  notes?: string | null;
}

/** Ticket-to-Router summary (read-only view inside ticket detail). */
export interface TicketRouterSummary {
  id: string;
  serialNumber: string;
  productName?: string;
  status?: RouterStatus;
}

/** Core ticket view model derived from frozen `TicketDto` for prop-driven UI. */
export interface TicketRow {
  id: string;
  ticketNumber: string;
  customerId: string;
  customer: TicketDto["customer"];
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

export type TicketFilter = Omit<QueryTicketsDto, "page" | "limit">;

/**
 * Form state for `POST /tickets`, aligned with frozen `CreateTicketDto`.
 * Router/IP are never supplied at creation (`allocate-ip` & `complete` handle them later).
 */
export interface CreateTicketFormValues extends Omit<CreateTicketDto, "priority"> {
  priority: TicketPriority;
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

/** Per-action pending/error state so independent mutations never block or mask each other. */
export interface TicketActionsState {
  assign?: ActionState;
  start?: ActionState;
  complete?: ActionState;
  cancel?: ActionState;
  uploadPhoto?: ActionState;
  rate?: ActionState;
}

// ─── M3a Technician Assignment Selector (Identity & Eligibility Only) ────────

/**
 * Minimal technician option required for M3a manual ticket assignment.
 * M3b operational check-in and load metrics belong to Issue #158 / PR #167.
 */
export interface AssignableTechnicianOption {
  id: string;
  name: string;
  status: UserStatus;
  assignedWarehouseName?: string | null;
}

// ─── M3c Live Tracking & Route History (over Frozen `@alfahd/types`) ─────────

/**
 * Presentation view model derived from frozen `LiveTechnicianLocationDto`
 * (`docs/contracts/ping-schema.md` §3). The authoritative wire DTO guarantees
 * non-null coordinates and `lastUpdatedAt` without `photoUrl`; this view model
 * relaxes those fields strictly for defensive UI rendering when a technician
 * has not emitted a valid GPS ping yet or supplies an avatar URL.
 */
export type LiveTechnicianLocationViewModel = Omit<
  LiveTechnicianLocationDto,
  "lat" | "lng" | "lastUpdatedAt"
> & {
  lat: number | null;
  lng: number | null;
  lastUpdatedAt: string | null;
  photoUrl?: string | null;
};

export interface TrackingFilter {
  search?: string;
  connection?: "ALL" | "ONLINE" | "OFFLINE";
  checkedIn?: "ALL" | "CHECKED_IN" | "NOT_CHECKED_IN";
}

export interface TrackingCapabilities {
  view: boolean;
  viewActiveTicket: boolean;
  viewTicketRoute: boolean;
}

// ─── M3b Technician Operations (Issue #158 / PR #167 Dispatch View) ───────────

/** Documented attendance check-in state for M3b dispatch eligibility context. */
export const TECHNICIAN_CHECKIN_STATES = [
  "CHECKED_IN",
  "CHECKED_OUT",
  "NOT_CHECKED_IN",
  "UNKNOWN",
] as const;

export type TechnicianCheckInState = (typeof TECHNICIAN_CHECKIN_STATES)[number];

/**
 * M3b technician operational summary for dispatch and redistribution views.
 * Kept separate from M3a's minimal `AssignableTechnicianOption`.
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

// ─── M3b Morning Batch, Intraday & Redistribution (over Frozen `@alfahd/types`) ──

/** Presentation enrichment over frozen `AssignmentSuggestionDto`. */
export interface AssignmentSuggestionItem extends AssignmentSuggestionDto {
  /** Optional hydrated ticket context supplied by container/preview (never fabricated). */
  ticket?: TicketRow;
}

/** Presentation enrichment over frozen `AssignmentBatchDto` (keeps `suggestions` optional). */
export interface MorningAssignmentBatch extends Omit<
  AssignmentBatchDto,
  "unplacedTicketIds" | "suggestions"
> {
  triggeredByName?: string | null;
  unplacedTicketIds: readonly string[];
  /** Optional supplied ticket details matching `unplacedTicketIds` (never fabricated). */
  unplacedTickets?: readonly TicketRow[];
  suggestions?: readonly AssignmentSuggestionItem[];
}

export interface OverrideSuggestionInput {
  suggestionId: string;
  overrideTechnicianId: string;
  overrideReason: string;
}

/** Form values matching frozen `MorningBatchSettingsDto`. */
export type MorningBatchSettings = MorningBatchSettingsDto;

/** Save payload matching frozen `UpdateMorningBatchSettingsDto` (all settings required on save). */
export interface UpdateMorningBatchSettingsInput extends MorningBatchSettingsDto {
  reason: string;
}

/** Presentation enrichment over frozen `RedistributionPreviewResponseDto`. */
export interface RedistributionPreviewModel extends Omit<
  RedistributionPreviewResponseDto,
  "batch"
> {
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
