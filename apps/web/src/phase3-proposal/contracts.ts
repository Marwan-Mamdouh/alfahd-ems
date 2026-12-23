/**
 * Phase 3 M3a Frontend View Models & Re-exports of Frozen `@alfahd/types` DTOs.
 *
 * Wire DTOs (`CustomerDto`, `TicketDto`, `CreateTicketDto`, `AssignTicketDto`,
 * `CancelTicketDto`, `SubmitTicketRatingDto`, etc.) are consumed directly from
 * `@alfahd/types` (frozen on `master` per Epic #176 / M3a contract).
 * Only presentation-specific view models and seam types live in this file.
 */
import type {
  AllocateTicketIpResponseDto,
  AssignTicketDto,
  CancelTicketDto,
  CompleteTicketDto,
  CreateCustomerDto,
  CreateTicketDto,
  CustomerDto,
  CustomerStatus,
  IpStatus,
  QueryCustomersDto,
  QueryTicketsDto,
  Role,
  RouterStatus,
  SubmitTicketRatingDto,
  TicketDto,
  TicketPhotoDto,
  TicketPriority,
  TicketStatus,
  TicketStatusHistoryDto,
  TicketType,
  UpdateCustomerDto,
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

export type {
  ActionState,
  AllocateTicketIpResponseDto,
  AssignTicketDto,
  CancelTicketDto,
  CompleteTicketDto,
  CreateCustomerDto,
  CreateTicketDto,
  CustomerDto,
  HistoricalPerson,
  ListProps,
  Mutation,
  Page,
  QueryCustomersDto,
  QueryTicketsDto,
  Remote,
  SubmitTicketRatingDto,
  TicketDto,
  TicketPhotoDto,
  TicketStatusHistoryDto,
  UpdateCustomerDto,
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

export interface CustomerStubFormValues extends CreateCustomerDto {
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
  status: IpStatus;
  isArchived: boolean;
  notes?: string | null;
}

/** Ticket-to-Router summary (read-only view inside ticket detail). */
export interface TicketRouterSummary {
  id: string;
  serialNumber: string;
  productName: string;
  status: RouterStatus;
}

/** Core ticket view model derived from frozen `TicketDto` for prop-driven UI. */
export interface TicketRow {
  id: string;
  ticketNumber: string;
  customerId: string;
  customer: Pick<CustomerDto, "id" | "name" | "phone" | "address" | "gpsLat" | "gpsLng" | "status">;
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

export type Phase3ProposalRole = Role;
