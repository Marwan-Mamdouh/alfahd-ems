import type { EmployeeLookupDto } from "@/core/api/types";
import type { TicketDto, TicketPhotoDto, TicketStatusHistoryDto } from "@alfahd/types";
import type {
  TechnicianOperationRow,
  TicketDetailModel,
  TicketPhotoItem,
  TicketRow,
  TicketStatusHistoryItem,
} from "@/phase3-proposal/contracts";

export function toTicketRow(dto: TicketDto): TicketRow {
  return {
    id: dto.id,
    ticketNumber: dto.ticketNumber,
    customerId: dto.customerId,
    customer: dto.customer ?? null,
    type: dto.type,
    priority: dto.priority,
    status: dto.status,
    description: dto.description,
    assignedTechnician: dto.assignedTechnicianId
      ? {
          id: dto.assignedTechnicianId,
          name: dto.assignedTechnicianName ?? null,
        }
      : null,
    assignedRouter: dto.assignedRouterId
      ? {
          id: dto.assignedRouterId,
          serialNumber: dto.assignedRouterSerialNumber ?? dto.assignedRouterId,
        }
      : null,
    assignedIp: dto.assignedIpId
      ? {
          id: dto.assignedIpId,
          address: dto.assignedIpAddress ?? dto.assignedIpId,
        }
      : null,
    assignedAt: dto.assignedAt,
    startedAt: dto.startedAt,
    completedAt: dto.completedAt,
    cancelledAt: dto.cancelledAt,
    cancellationReason: dto.cancellationReason,
    cancelledBy: dto.cancelledBy ? { id: dto.cancelledBy, name: null } : null,
    customerRating: dto.customerRating,
    ratingFeedback: dto.ratingFeedback,
    ratedBy: dto.ratedBy ? { id: dto.ratedBy, name: null } : null,
    ratedAt: dto.ratedAt,
    createdBy: { id: dto.createdByUserId, name: null },
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt,
    photosCount: dto.photos?.length ?? 0,
  };
}

function toPhotoItem(dto: TicketPhotoDto): TicketPhotoItem {
  return {
    id: dto.id,
    ticketId: dto.ticketId,
    photoUrl: dto.photoUrl,
    mimeType: dto.mimeType,
    sizeBytes: dto.sizeBytes,
    uploadedBy: { id: dto.uploadedBy, name: dto.uploadedByName ?? null },
    createdAt: dto.createdAt,
  };
}

function toHistoryItem(dto: TicketStatusHistoryDto): TicketStatusHistoryItem {
  return {
    id: dto.id,
    ticketId: dto.ticketId,
    fromStatus: dto.fromStatus,
    toStatus: dto.toStatus,
    changedBy: { id: dto.changedBy, name: dto.changedByName ?? null },
    reason: dto.reason,
    createdAt: dto.createdAt,
  };
}

export function toTicketDetailModel(dto: TicketDto): TicketDetailModel {
  return {
    ...toTicketRow(dto),
    photos: (dto.photos ?? []).map(toPhotoItem),
    history: (dto.statusHistory ?? []).map(toHistoryItem),
  };
}

export function lookupToTechnicianRow(tech: EmployeeLookupDto): TechnicianOperationRow {
  return {
    id: tech.id,
    name: tech.name,
    photoUrl: null,
    status: tech.status,
    assignedWarehouseId: tech.assignedWarehouseId ?? null,
    assignedWarehouseName: null,
    checkInState: "UNKNOWN",
    lastCheckInAt: null,
    assignedTicketsCount: 0,
    inProgressTicketNumber: null,
  };
}
