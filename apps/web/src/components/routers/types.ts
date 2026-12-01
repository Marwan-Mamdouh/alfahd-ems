/**
 * Router Management — Frontend Display Models
 *
 * Real domain types backed by @alfahd/types.
 */

import type {
  JobStatusResponseDto,
  RouterStatus,
  RouterPhysicalCondition,
  RouterHolderType,
} from "@alfahd/types";

export type { RouterStatus, RouterPhysicalCondition, RouterHolderType };

export interface RouterRow {
  id: string;
  serialNumber: string;
  productId: string;
  productName: string;
  productSku?: string;
  productModel?: string;
  status: RouterStatus;
  physicalCondition: RouterPhysicalCondition;
  warehouseId: string | null;
  warehouseName: string | null;
  externalLocation: string | null;
  currentHolderType: RouterHolderType | null;
  currentHolderId: string | null;
  currentHolderName?: string | null;
  notes: string | null;
  createdAt: string;
}

export interface RouterRegistrationFormValues {
  serialNumber: string;
  productId: string;
  warehouseId: string;
  physicalCondition: RouterPhysicalCondition;
  isNewReceipt: boolean;
  notes: string;
}

// Retain alias for backward compatibility with existing imports
export type RouterFormValues = RouterRegistrationFormValues;

export interface RouterAssignmentFormValues {
  routerId: string;
  technicianId: string;
  notes: string;
}

export interface RouterTransitionFormValues {
  status: RouterStatus;
  reason: string;
  targetWarehouseId?: string;
  notes?: string;
}

export interface RouterConditionFormValues {
  physicalCondition: RouterPhysicalCondition;
  locationType: "warehouse" | "external";
  warehouseId?: string;
  externalLocation?: string;
  reason: string;
}

export interface RouterAssignmentItem {
  id: string;
  routerId: string;
  holderType: RouterHolderType;
  warehouseId: string | null;
  warehouseName?: string | null;
  technicianId: string | null;
  technicianName?: string | null;
  customerId?: string | null;
  customerName?: string | null;
  previousHolderType?: RouterHolderType | null;
  previousHolderId?: string | null;
  previousHolderName?: string | null;
  assignedBy: string;
  assignedByName?: string | null;
  assignedAt: string;
  releasedAt: string | null;
  notes: string | null;
}

export interface RouterConditionHistoryItem {
  id: string;
  routerId: string;
  fromCondition: RouterPhysicalCondition;
  toCondition: RouterPhysicalCondition;
  fromWarehouseId: string | null;
  fromWarehouseName?: string | null;
  toWarehouseId: string | null;
  toWarehouseName?: string | null;
  externalLocation: string | null;
  reason: string;
  changedBy: string;
  changedByName?: string | null;
  createdAt: string;
}

export interface RouterStatusHistoryItem {
  id: string;
  routerId: string;
  fromStatus: RouterStatus;
  toStatus: RouterStatus;
  reason: string;
  changedBy: string;
  changedByName?: string | null;
  createdAt: string;
}

export interface RouterAuditFeedState<T> {
  items: readonly T[];
  isLoading?: boolean;
  error?: string | Error | null;
  isForbidden?: boolean;
  onRetry?: () => void;
}

export interface RouterHistoryRow {
  id: string;
  routerId: string;
  action: string;
  previousStatus: RouterStatus | null;
  newStatus: RouterStatus;
  performedBy: string;
  createdAt: string;
  notes: string | null;
}

export interface RouterCapabilities {
  assign: boolean;
  transition: boolean;
  updateCondition: boolean;
  export: boolean;
  viewHistory: boolean;
}

export type JobStatusType = JobStatusResponseDto["status"];

export interface RouterReportJobState {
  id?: string;
  status: JobStatusType;
  error?: string | null;
}
