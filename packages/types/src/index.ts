type ValueMap<T extends readonly string[]> = { readonly [Value in T[number]]: Value };

function toValueMap<const T extends readonly string[]>(values: T): ValueMap<T> {
  return Object.fromEntries(values.map((value) => [value, value])) as ValueMap<T>;
}

// ─── Roles ────────────────────────────────────────────────────────────────────
export const Role = {
  ADMIN: 'ADMIN',
  WAREHOUSE_STAFF: 'WAREHOUSE_STAFF',
  CS: 'CS',
  TECHNICIAN: 'TECHNICIAN',
} as const;

export type Role = (typeof Role)[keyof typeof Role];

// ─── Auth DTOs ──────────────────────────────────────────────────────────────
export interface LoginRequestDto {
  email: string;
  password: string;
}

export interface LoginResponseDto {
  accessToken: string;
  // Refresh token is handled via HTTP-only cookie for web, or explicitly returned for mobile
  refreshToken?: string;
  user: UserDto;
}

export interface RefreshTokenRequestDto {
  // Used by mobile apps; web clients send no token and rely on the HTTP-only
  // refresh cookie, so this is optional. At least one of cookie/body must be
  // present or the request is rejected with 401.
  refreshToken?: string;
}

export interface RefreshTokenResponseDto {
  accessToken: string;
  /**
   * New opaque refresh token id issued by this refresh. The token just used is
   * invalidated (rotation, issue #9). Mobile clients must persist it; the web
   * client keeps using the HTTP-only cookie and ignores this field.
   */
  refreshToken: string;
}

export interface ForgotPasswordRequestDto {
  email: string;
}

export interface ResetPasswordRequestDto {
  token: string;
  newPassword: string;
}

export interface ChangePasswordRequestDto {
  oldPassword: string;
  newPassword: string;
}

// ─── User DTOs ──────────────────────────────────────────────────────────────
export interface UserDto {
  id: string;
  email: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
}

export interface CreateUserDto {
  email: string;
  password: string; // Initially set by admin
  role: Role;
}

export interface UpdateUserDto {
  email?: string;
  role?: Role;
  isActive?: boolean; // Used for soft-deactivation
}

// ─── Ticket ───────────────────────────────────────────────────────────────────
export const TICKET_STATUSES = [
  'PENDING',
  'ASSIGNED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
] as const;
export const TicketStatus = toValueMap(TICKET_STATUSES);
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const TICKET_TYPES = [
  'INSTALLATION',
  'TECHNICAL_ISSUE',
  'COMPLAINT',
  'MAINTENANCE',
] as const;
export const TicketType = toValueMap(TICKET_TYPES);
export type TicketType = (typeof TICKET_TYPES)[number];

export const TICKET_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
export const TicketPriority = toValueMap(TICKET_PRIORITIES);
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

// ─── Router ───────────────────────────────────────────────────────────────────
export const ROUTER_STATUSES = [
  'AVAILABLE',
  'ASSIGNED_TO_TECHNICIAN',
  'INSTALLED_AT_CUSTOMER',
  'RETURNED',
  'DAMAGED',
  'UNDER_REPAIR',
  'LOST',
  'DECOMMISSIONED',
] as const;

// Keep the existing object API while making each tuple the source of truth.
export const RouterStatus = toValueMap(ROUTER_STATUSES);

export type RouterStatus = (typeof ROUTER_STATUSES)[number];

export const ALLOWED_ROUTER_TRANSITIONS: Record<RouterStatus, readonly RouterStatus[]> = {
  AVAILABLE: ['ASSIGNED_TO_TECHNICIAN'],
  ASSIGNED_TO_TECHNICIAN: ['INSTALLED_AT_CUSTOMER', 'RETURNED', 'DAMAGED', 'LOST'],
  INSTALLED_AT_CUSTOMER: ['RETURNED'],
  RETURNED: ['AVAILABLE', 'UNDER_REPAIR', 'DAMAGED'],
  DAMAGED: ['UNDER_REPAIR', 'DECOMMISSIONED'],
  UNDER_REPAIR: ['AVAILABLE', 'DECOMMISSIONED'],
  LOST: [],
  DECOMMISSIONED: [],
};

export const ROUTER_HOLDER_TYPES = ['WAREHOUSE', 'TECHNICIAN', 'CUSTOMER'] as const;
export const RouterHolderType = toValueMap(ROUTER_HOLDER_TYPES);

export type RouterHolderType = (typeof ROUTER_HOLDER_TYPES)[number];

export const ROUTER_PHYSICAL_CONDITIONS = [
  'SERVICEABLE',
  'DAMAGED',
  'UNDER_REPAIR',
] as const;
export const RouterPhysicalCondition = toValueMap(ROUTER_PHYSICAL_CONDITIONS);

export type RouterPhysicalCondition = (typeof ROUTER_PHYSICAL_CONDITIONS)[number];

// ─── IP Address ───────────────────────────────────────────────────────────────
export const IP_STATUSES = ['FREE', 'RESERVED'] as const;
export const IpStatus = toValueMap(IP_STATUSES);

export type IpStatus = (typeof IP_STATUSES)[number];

export const IP_HISTORY_ACTIONS = [
  'CREATE',
  'RESERVE',
  'RELEASE',
  'ARCHIVE',
  'UNARCHIVE',
  'UPDATE_METADATA',
] as const;
export const IpHistoryAction = toValueMap(IP_HISTORY_ACTIONS);

export type IpHistoryAction = (typeof IP_HISTORY_ACTIONS)[number];

// ─── Attendance ───────────────────────────────────────────────────────────────
export const ATTENDANCE_STATUSES = [
  'ON_TIME',
  'LATE',
] as const;

export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const AttendanceStatus = {
  ON_TIME: 'ON_TIME',
  LATE: 'LATE',
} as const;

// ─── Customer ─────────────────────────────────────────────────────────────────
export const CUSTOMER_STATUSES = ['ACTIVE', 'INACTIVE', 'SUSPENDED'] as const;
export const CustomerStatus = toValueMap(CUSTOMER_STATUSES);
export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];

// ─── Department ───────────────────────────────────────────────────────────────
export const DEPARTMENTS = [
  'TECHNICAL',
  'CUSTOMER_SERVICE',
  'WAREHOUSE',
  'MANAGEMENT',
] as const;

export type Department = (typeof DEPARTMENTS)[number];

export const Department = {
  TECHNICAL: 'TECHNICAL',
  CUSTOMER_SERVICE: 'CUSTOMER_SERVICE',
  WAREHOUSE: 'WAREHOUSE',
  MANAGEMENT: 'MANAGEMENT',
} as const;

// ─── User / Employee Status ───────────────────────────────────────────────────
export const USER_STATUSES = [
  'ACTIVE',
  'ON_LEAVE',
  'INACTIVE',
] as const;

export type UserStatus = (typeof USER_STATUSES)[number];

export const UserStatus = {
  ACTIVE: 'ACTIVE',
  ON_LEAVE: 'ON_LEAVE',
  INACTIVE: 'INACTIVE',
} as const;

export const EmployeeStatus = UserStatus;
export type EmployeeStatus = UserStatus;

// ─── Employee DTOs ────────────────────────────────────────────────────────────
export interface EmployeeDto {
  id: string;
  name: string;
  email: string;
  role: Role;
  department: Department | null;
  phone?: string | null;
  nationalId?: string | null;
  hireDate?: string | null;
  status: UserStatus;
  assignedWarehouseId?: string | null;
  profilePhotoKey?: string | null;
  photoUrl?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface EmployeePhotoUploadResponseDto {
  profilePhotoKey: string;
  url: string;
}

export interface CreateEmployeeDto {
  name: string;
  email: string;
  role: Role;
  department?: Department;
  phone?: string;
  nationalId?: string;
  hireDate?: string;
  assignedWarehouseId?: string;
}

export type CreateEmployeeRequestDto = CreateEmployeeDto;

export interface UpdateEmployeeDto {
  name?: string;
  department?: Department;
  phone?: string | null;
  assignedWarehouseId?: string | null;
}

export type UpdateEmployeeRequestDto = UpdateEmployeeDto;

export interface UpdateEmployeeStatusDto {
  status: UserStatus;
  reason: string;
}

export type UpdateEmployeeStatusRequestDto = UpdateEmployeeStatusDto;

export interface EmployeeQueryDto {
  role?: Role;
  department?: Department;
  status?: UserStatus;
  warehouse_id?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface EmployeeLookupDto {
  id: string;
  name: string;
  role: Role;
  status: UserStatus;
  isEligible: boolean;
  assignedWarehouseId?: string | null;
}

export interface EmployeeLookupQueryDto {
  role?: Role;
  warehouseId?: string;
  /** @deprecated Wire backward-compatibility alias for warehouseId */
  warehouse_id?: string;
  status?: UserStatus;
  q?: string;
  limit?: number;
}

// ─── Attendance DTOs ──────────────────────────────────────────────────────────
export interface CheckInRequestDto {
  lat: number;
  lng: number;
}

export type CheckInDto = CheckInRequestDto;

export interface AttendanceRecordDto {
  id: string;
  userId?: string;
  workDate: string;
  checkInAt: string;
  checkInLat?: number;
  checkInLng?: number;
  checkInDistanceM: number;
  checkOutAt?: string | null;
  status: AttendanceStatus;
  hoursWorked?: number | null;
  overrideReason?: string | null;
  overriddenBy?: string | null;
  overriddenAt?: string | null;
}

export interface OverrideAttendanceDto {
  checkInAt?: string;
  checkOutAt?: string;
  status?: AttendanceStatus;
  overrideReason: string;
}

export type OverrideAttendanceRequestDto = OverrideAttendanceDto;

export interface AttendanceQueryDto {
  from?: string;
  to?: string;
  department?: Department;
  employee_id?: string;
}

export interface AttendanceListQueryDto extends AttendanceQueryDto {
  status?: AttendanceStatus;
  page?: number;
  pageSize?: number;
}

export interface AttendanceListItemDto {
  id: string;
  userId: string;
  employeeName: string;
  department: Department | null;
  workDate: string;
  checkInAt: string;
  checkOutAt: string | null;
  checkInDistanceM: number;
  hoursWorked: number | null;
  status: AttendanceStatus;
  overrideReason: string | null;
  overriddenBy: string | null;
  overriddenAt: string | null;
}

export interface AttendanceListResponseDto {
  items: AttendanceListItemDto[];
  page: number;
  pageSize: number;
  filteredTotal: number;
  totals: { total: number; onTime: number; late: number };
}

export interface AttendanceAssignedWarehouseDto {
  id: string;
  name: string;
  gpsLat: number;
  gpsLng: number;
}

export interface AttendanceMeQueryDto {
  page?: number;
  pageSize?: number;
}

export interface AttendanceMeResponseDto {
  today: AttendanceRecordDto | null;
  assignedWarehouse: AttendanceAssignedWarehouseDto | null;
  history: {
    items: AttendanceRecordDto[];
    total: number;
    page: number;
    pageSize: number;
  };
}

export interface JobStatusResponseDto {
  id: string;
  status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';
  downloadUrl?: string | null;
  error?: string | null;
  inserted?: number;
  skipped?: number;
  errors?: Array<{
    row: number;
    address: string;
    reason: string;
  }>;
  result?: IpImportResultDto | null;
}

// ─── Router DTOs ──────────────────────────────────────────────────────────────
export interface RouterDto {
  id: string;
  serialNumber: string;
  productId: string;
  status: RouterStatus;
  physicalCondition: RouterPhysicalCondition;
  warehouseId: string | null;
  externalLocation: string | null;
  currentHolderType: RouterHolderType | null;
  currentHolderId: string | null;
  currentHolderName?: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  product?: {
    id: string;
    name: string;
    sku: string;
    model: string;
  };
  warehouse?: {
    id: string;
    name: string;
  } | null;
}

export interface RouterAssignmentDto {
  id: string;
  routerId: string;
  holderType: RouterHolderType;
  warehouseId: string | null;
  warehouseName?: string | null;
  technicianId: string | null;
  technicianName?: string | null;
  customerId: string | null;
  assignedAt: string;
  releasedAt: string | null;
  assignedBy: string;
  assignedByName?: string | null;
  notes: string | null;
}

export interface RouterConditionHistoryDto {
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

export interface RouterStatusHistoryDto {
  id: string;
  routerId: string;
  fromStatus: RouterStatus;
  toStatus: RouterStatus;
  reason: string;
  changedBy: string;
  changedByName?: string | null;
  createdAt: string;
}

export interface CreateRouterDto {
  serialNumber: string;
  productId: string;
  warehouseId: string;
  physicalCondition?: RouterPhysicalCondition;
  isNewReceipt?: boolean; // true = new inbound receipt (+1 quantity), false/undefined = register existing stock (+0)
  notes?: string;
}

export interface AssignRouterDto {
  technicianId: string;
  notes?: string;
}

export interface UpdateRouterConditionDto {
  physicalCondition: RouterPhysicalCondition;
  warehouseId?: string;
  externalLocation?: string;
  reason: string;
}

export interface TransitionRouterDto {
  status: RouterStatus;
  reason: string;
  targetWarehouseId?: string;
  customerId?: string;
  expectedTechnicianId?: string;
  notes?: string;
}

export interface RouterQueryDto {
  status?: RouterStatus;
  physicalCondition?: RouterPhysicalCondition;
  warehouseId?: string;
  productId?: string;
  search?: string;
  page?: number;
  limit?: number;
}

// ─── IP Address DTOs ──────────────────────────────────────────────────────────
export interface IpAddressDto {
  id: string;
  address: string;
  status: IpStatus;
  isArchived: boolean;
  customerId: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateIpDto {
  address: string;
  notes?: string;
}

export interface UpdateIpDto {
  notes?: string;
}

export interface IpHistoryDto {
  id: string;
  ipId: string;
  fromStatus: IpStatus;
  toStatus: IpStatus;
  action: IpHistoryAction;
  reason: string | null;
  metadataBefore?: Record<string, unknown> | null;
  metadataAfter?: Record<string, unknown> | null;
  actorId: string;
  createdAt: string;
}

export interface IpQueryDto {
  status?: IpStatus;
  isArchived?: boolean;
  search?: string;
  page?: number;
  limit?: number;
}

export interface IpImportResultDto {
  total: number;
  inserted: number;
  skipped: number;
  errors: Array<{
    row: number;
    address: string;
    reason: string;
  }>;
}

// ─── Router Inventory Report DTOs ─────────────────────────────────────────────
export interface RouterReportQueryDto {
  warehouseId?: string;
}

// ─── Stock Movement ───────────────────────────────────────────────────────────
export const STOCK_MOVEMENT_TYPES = [
  'INBOUND_SUPPLIER',
  'OUTBOUND_TECHNICIAN',
  'RETURN_TECHNICIAN',
  'TRANSFER_WAREHOUSE',
  'ADJUSTMENT',
] as const;

export const StockMovementType = toValueMap(STOCK_MOVEMENT_TYPES);

export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];

// ─── Warehouse DTOs ───────────────────────────────────────────────────────────
export interface WarehouseDto {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  geofenceRadiusMeters: number;
  managerId: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateWarehouseDto {
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  geofenceRadiusMeters?: number;
  managerId?: string | null;
}

export interface UpdateWarehouseDto {
  name?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  geofenceRadiusMeters?: number;
  managerId?: string | null;
  isActive?: boolean;
}

export interface QueryWarehousesDto {
  search?: string;
  limit?: number;
  offset?: number;
}

// ─── Product DTOs ─────────────────────────────────────────────────────────────
export interface ProductDto {
  id: string;
  name: string;
  sku: string;
  model: string;
  category: string;
  description: string | null;
  lowStockThreshold: number;
  isSerialized: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  totalStock?: number;
  isLowStock?: boolean;
}

export interface CreateProductDto {
  name: string;
  sku: string;
  model: string;
  category: string;
  description?: string | null;
  lowStockThreshold?: number;
}

export interface UpdateProductDto {
  name?: string;
  sku?: string;
  model?: string;
  category?: string;
  description?: string | null;
  lowStockThreshold?: number;
}

export interface QueryProductsDto {
  search?: string;
  category?: string;
  isLowStock?: boolean;
  activeOnly?: boolean;
  isActive?: boolean;
  limit?: number;
  offset?: number;
}

// ─── Inventory DTOs ───────────────────────────────────────────────────────────
export interface InboundStockDto {
  productId: string;
  warehouseId: string;
  quantity: number;
  supplierName: string;
  notes?: string;
  responsibleUserId?: string;
}

export interface OutboundStockDto {
  productId: string;
  warehouseId: string;
  quantity: number;
  technicianId: string;
  notes?: string;
  responsibleUserId?: string;
}

export interface ReturnStockDto {
  productId: string;
  warehouseId: string;
  quantity: number;
  technicianId: string;
  notes?: string;
  responsibleUserId?: string;
}

export interface TransferStockDto {
  productId: string;
  fromWarehouseId: string;
  toWarehouseId: string;
  quantity: number;
  notes?: string;
  responsibleUserId?: string;
}

export interface AdjustStockDto {
  productId: string;
  warehouseId: string;
  newQuantity: number;
  notes: string;
  responsibleUserId?: string;
}

export interface StockMovementDto {
  id: string;
  productId: string;
  warehouseId: string;
  movementType: StockMovementType;
  quantity: number;
  supplierName?: string | null;
  technicianId?: string | null;
  technicianName?: string | null;
  responsibleUserId: string;
  responsibleUserName?: string | null;
  notes?: string | null;
  createdAt: string;
  product?: {
    id: string;
    name: string;
    sku: string;
  };
  warehouse?: {
    id: string;
    name: string;
  };
}

export interface InventoryBalanceDto {
  id: string;
  warehouseId: string;
  productId: string;
  quantity: number;
  updatedAt: string;
  product?: {
    id: string;
    name: string;
    sku: string;
    model: string;
    category: string;
    lowStockThreshold: number;
    isSerialized?: boolean;
  };
  warehouse?: {
    id: string;
    name: string;
  };
}

export type WarehouseInventoryDto = InventoryBalanceDto;

export interface QueryInventoryDto {
  warehouseId?: string;
  productId?: string;
  limit?: number;
  offset?: number;
}

export interface QueryStockMovementsDto {
  warehouseId?: string;
  productId?: string;
  movementType?: StockMovementType;
  technicianId?: string;
  limit?: number;
  offset?: number;
}

// ─── Phase 3: Dispatch & Push Notification Enums ──────────────────────────────
export const ASSIGNMENT_BATCH_TYPES = ['MORNING', 'INTRADAY', 'REDISTRIBUTION'] as const;
export const AssignmentBatchType = toValueMap(ASSIGNMENT_BATCH_TYPES);
export type AssignmentBatchType = (typeof ASSIGNMENT_BATCH_TYPES)[number];

export const ASSIGNMENT_BATCH_STATUSES = ['DRAFT', 'PARTIAL', 'COMPLETED'] as const;
export const AssignmentBatchStatus = toValueMap(ASSIGNMENT_BATCH_STATUSES);
export type AssignmentBatchStatus = (typeof ASSIGNMENT_BATCH_STATUSES)[number];

export const ASSIGNMENT_SUGGESTION_STATUSES = [
  'PROPOSED',
  'CONFIRMED',
  'REJECTED',
  'SUPERSEDED',
] as const;
export const AssignmentSuggestionStatus = toValueMap(ASSIGNMENT_SUGGESTION_STATUSES);
export type AssignmentSuggestionStatus = (typeof ASSIGNMENT_SUGGESTION_STATUSES)[number];

export const PUSH_NOTIFICATION_TYPES = [
  'BATCH_CONFIRMED',
  'URGENT_ASSIGNED',
  'TICKET_REASSIGNED_IN',
  'TICKET_REASSIGNED_OUT',
] as const;
export const PushNotificationType = toValueMap(PUSH_NOTIFICATION_TYPES);
export type PushNotificationType = (typeof PUSH_NOTIFICATION_TYPES)[number];

export const DEVICE_PLATFORMS = ['ANDROID'] as const;
export const DevicePlatform = toValueMap(DEVICE_PLATFORMS);
export type DevicePlatform = (typeof DEVICE_PLATFORMS)[number];

// ─── Customer DTOs (M3a + M4b CRM) ────────────────────────────────────────────
export interface CustomerDto {
  id: string;
  name: string;
  phone: string;
  address: string;
  nationalId: string | null;
  subscriptionPlan: string | null;
  gpsLat: number | null;
  gpsLng: number | null;
  status: CustomerStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerAssignedIpDto {
  id: string;
  address: string;
  status: IpStatus;
}

export interface CustomerInstalledRouterDto {
  id: string;
  serialNumber: string;
  productId: string;
  status: RouterStatus;
  assignedAt: string;
}

export interface CustomerTicketCountsDto {
  total: number;
  pending: number;
  assigned: number;
  inProgress: number;
  completed: number;
  cancelled: number;
}

export interface CustomerDetailDto extends CustomerDto {
  averageRating: number | null;
  ratedTicketCount: number;
  activeIpAddresses: CustomerAssignedIpDto[];
  installedRouters: CustomerInstalledRouterDto[];
  ticketCounts: CustomerTicketCountsDto;
}

export interface CreateCustomerDto {
  name: string;
  phone: string;
  address: string;
  nationalId?: string | null;
  subscriptionPlan?: string | null;
  gpsLat?: number;
  gpsLng?: number;
  locationLink?: string;
}

export interface UpdateCustomerDto {
  name?: string;
  phone?: string;
  address?: string;
  nationalId?: string | null;
  subscriptionPlan?: string | null;
  gpsLat?: number | null;
  gpsLng?: number | null;
  locationLink?: string;
}

export interface UpdateCustomerStatusDto {
  status: CustomerStatus;
  reason: string;
}

export interface UpdateCustomerStatusResponseDto extends CustomerDto {
  releasedIpIds: string[];
  installedRoutersToRetrieve: CustomerInstalledRouterDto[];
}

export interface CustomerListQueryDto {
  q?: string;
  status?: CustomerStatus;
  subscriptionPlan?: string;
  page?: number;
  pageSize?: number;
}

export interface ParseLocationLinkDto {
  link: string;
}

export interface ParsedCoordinatesDto {
  gpsLat: number;
  gpsLng: number;
}

/** @deprecated Legacy M3a query DTO; use CustomerListQueryDto for M4b CRM endpoints. */
export interface QueryCustomersDto {
  status?: CustomerStatus;
  search?: string;
  page?: number;
  limit?: number;
}

// ─── Phase 3: Ticket DTOs (M3a) ───────────────────────────────────────────────
export interface TicketStatusHistoryDto {
  id: string;
  ticketId: string;
  fromStatus: TicketStatus;
  toStatus: TicketStatus;
  changedBy: string;
  changedByName?: string | null;
  reason: string | null;
  createdAt: string;
}

export interface TicketPhotoDto {
  id: string;
  ticketId: string;
  photoUrl: string;
  storageKey: string;
  mimeType: string | null;
  sizeBytes: number | null;
  uploadedBy: string;
  uploadedByName?: string | null;
  createdAt: string;
}

export interface TicketDto {
  id: string;
  ticketNumber: string;
  customerId: string;
  customer?: Pick<CustomerDto, 'id' | 'name' | 'phone' | 'address' | 'gpsLat' | 'gpsLng'> | null;
  type: TicketType;
  priority: TicketPriority;
  status: TicketStatus;
  description: string;
  assignedTechnicianId: string | null;
  assignedTechnicianName?: string | null;
  assignedRouterId: string | null;
  assignedRouterSerial: string | null;
  /** @deprecated Legacy alias used by web mapper; prefer assignedRouterSerial. */
  assignedRouterSerialNumber?: string | null;
  assignedIpId: string | null;
  assignedIpAddress: string | null;
  assignedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  cancelledBy: string | null;
  customerRating: number | null;
  ratingFeedback: string | null;
  ratedBy: string | null;
  ratedAt: string | null;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
  statusHistory?: TicketStatusHistoryDto[];
  photos?: TicketPhotoDto[];
}

export interface CreateTicketDto {
  customerId: string;
  type: TicketType;
  priority?: TicketPriority;
  description: string;
}

export interface QueryTicketsDto {
  status?: TicketStatus;
  type?: TicketType;
  priority?: TicketPriority;
  assignedTechnicianId?: string;
  customerId?: string;
  from?: string;
  to?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export interface AssignTicketDto {
  technicianId: string;
  reason?: string;
}

export interface CompleteTicketDto {
  routerId?: string;
  notes?: string;
}

export interface CancelTicketDto {
  reason: string;
}

export interface SubmitTicketRatingDto {
  rating: number;
  feedback?: string;
}

export interface AllocateTicketIpResponseDto {
  ticketId: string;
  ipAddress: IpAddressDto;
  alreadyAllocated: boolean;
}

// ─── Phase 3: Dispatch & Assignment Batch DTOs (M3b) ──────────────────────────
export interface MorningBatchSettingsDto {
  enabled: boolean;
  cronTime: string;
  weekdays: number[];
  dailyCap: number;
  loadPenaltyKm: number;
}

export interface UpdateMorningBatchSettingsDto extends Partial<MorningBatchSettingsDto> {
  reason: string;
}

export interface TechnicianBatchSnapshotDto {
  monthlyCompletedInstalls: number;
  activeLoadAtRun: number;
  warehouseId: string | null;
}

export interface AssignmentSuggestionScoreDetailsDto {
  rule: string;
  monthlyInstalls: number;
  activeLoad: number;
  distanceKm: number | null;
  warehouseFallback: boolean;
}

export interface AssignmentSuggestionDto {
  id: string;
  batchId: string;
  ticketId: string;
  ticketNumber?: string;
  ticketType?: TicketType;
  ticketPriority?: TicketPriority;
  suggestedTechnicianId: string;
  suggestedTechnicianName?: string | null;
  confirmedTechnicianId: string | null;
  confirmedTechnicianName?: string | null;
  status: AssignmentSuggestionStatus;
  scoreDetails: AssignmentSuggestionScoreDetailsDto;
  overrideReason: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export interface AssignmentBatchDto {
  id: string;
  type: AssignmentBatchType;
  status: AssignmentBatchStatus;
  runDate: string;
  triggeredBy: string | null;
  technicianSnapshots: Record<string, TechnicianBatchSnapshotDto>;
  unplacedTicketIds: string[];
  createdAt: string;
  updatedAt: string;
  suggestions?: AssignmentSuggestionDto[];
}

export interface QueryAssignmentBatchesDto {
  type?: AssignmentBatchType;
  status?: AssignmentBatchStatus;
  runDate?: string;
  page?: number;
  limit?: number;
}

export interface DecideAssignmentSuggestionDto {
  decision: 'CONFIRMED' | 'REJECTED';
  overrideTechnicianId?: string;
  overrideReason?: string;
}

export interface BatchSuggestionDecisionDto extends DecideAssignmentSuggestionDto {
  suggestionId: string;
}

export interface ConfirmAssignmentBatchDto {
  decisions: BatchSuggestionDecisionDto[];
}

export interface RedistributionPreviewResponseDto {
  sourceTechnicianId: string;
  batch: AssignmentBatchDto;
}

// ─── Phase 3: Live GPS Tracking DTOs (M3c) ────────────────────────────────────
export interface LocationPingPayloadDto {
  lat: number;
  lng: number;
  accuracyM?: number;
  speedMps?: number;
  recordedAt?: string;
}

export interface LocationPingAckDto {
  ok: boolean;
  code?: 'NOT_CHECKED_IN' | 'FORBIDDEN' | 'INVALID_PAYLOAD';
  serverReceivedAt?: string;
}

export interface LiveTechnicianLocationDto {
  technicianId: string;
  name: string;
  lat: number;
  lng: number;
  activeTicketId: string | null;
  activeTicketNumber: string | null;
  isOnline: boolean;
  isCheckedIn: boolean;
  lastUpdatedAt: string;
}

export interface TicketRoutePointDto {
  lat: number;
  lng: number;
  recordedAt: string;
}

// ─── Phase 3: Push Notification & Device Token DTOs (M3c) ─────────────────────
export interface RegisterDeviceTokenDto {
  deviceId: string;
  token: string;
  platform?: DevicePlatform;
}

export interface DeviceTokenDto {
  id: string;
  userId: string;
  deviceId: string;
  token: string;
  platform: DevicePlatform;
  isActive: boolean;
  lastSeenAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface SendPushJobPayloadDto {
  type: PushNotificationType;
  recipientUserId: string;
  title: string;
  body: string;
  data: Record<string, string>;
}

export type SendPushJobPayload = SendPushJobPayloadDto;

// ─── Phase 4: Reports, Dashboard & System Config (M4b) ───────────────────────
export const REPORT_JOB_TYPES = [
  'ATTENDANCE_SUMMARY',
  'ROUTER_INVENTORY_REPORT',
  'IP_POOL_REPORT',
  'TECHNICIAN_PERFORMANCE',
  'TICKET_SUMMARY',
] as const;
export type ReportJobType = (typeof REPORT_JOB_TYPES)[number];

export const REPORT_FORMATS = ['XLSX', 'PDF'] as const;
export type ReportFormat = (typeof REPORT_FORMATS)[number];

export const REPORT_JOB_STATUSES = [
  'QUEUED',
  'RUNNING',
  'COMPLETED',
  'FAILED',
] as const;
export type ReportJobStatus = (typeof REPORT_JOB_STATUSES)[number];

export interface ReportJobDto {
  id: string;
  type: ReportJobType;
  format: ReportFormat;
  status: ReportJobStatus;
  params: Record<string, unknown>;
  requestedBy: string;
  downloadUrl: string | null;
  totalRows: number | null;
  error: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  expiresAt: string | null;
}

export interface DashboardSummaryDto {
  generatedAt: string;
  tickets: {
    byStatus: Record<TicketStatus, number>;
    urgentOpen: number;
    createdToday: number;
    completedToday: number;
    avgResponseMinutes30d: number | null;
    avgRating30d: number | null;
  } | null;
  attendance: {
    checkedInToday: number;
    lateToday: number;
    onLeaveTechnicians: number;
  } | null;
  supply: {
    lowStockProducts: number;
    routersByStatus: Record<RouterStatus, number>;
    ipsFree: number;
    ipsReserved: number;
  } | null;
  customers: {
    active: number;
    suspended: number;
    inactive: number;
  } | null;
}

export interface SystemSettingDto<T = Record<string, unknown>> {
  key: string;
  value: T;
  source: 'database' | 'env_default';
  updatedBy: string | null;
  updatedAt: string | null;
}

export interface UpdateSystemSettingDto<T = Record<string, unknown>> {
  value: T;
  reason: string;
}
