/** Synthetic fixtures only; no real users, provider URLs or API implementations. */
import type {
  ActionState,
  AttendanceCapabilities,
  AttendanceLoadState,
  AttendanceRow,
  CreatedEmployeePhotoRetry,
  EmployeeAttendanceHistoryProps,
  EmployeeCapabilities,
  EmployeePhotoProps,
  EmployeeRow,
  InventoryForm,
  InventoryRow,
  IpCapabilities,
  IpHistoryProps,
  IpRow,
  Job,
  Lookup,
  ManagerSelector,
  MovementHistoryProps,
  Mutation,
  Page,
  ProductProps,
  ProductRow,
  Remote,
  ReportJob,
  RouterAuditProps,
  RouterRow,
  WarehouseForm,
  WarehouseRow,
} from "./interfaces";

const employeeId = "11111111-1111-4111-8111-111111111111";
const warehouseId = "22222222-2222-4222-8222-222222222222";
const productId = "33333333-3333-4333-8333-333333333333";
const date = "2026-11-08T09:00:00.000Z";

export const employee = {
  id: employeeId,
  name: "Example Employee",
  email: "employee@example.invalid",
  role: "TECHNICIAN",
  department: "TECHNICAL",
  status: "ACTIVE",
  assignedWarehouseId: warehouseId,
  warehouseName: "Example warehouse",
  photoUrl: null,
  createdAt: date,
} satisfies EmployeeRow;
export const attendance = {
  id: "44444444-4444-4444-8444-444444444444",
  userId: employeeId,
  employeeName: "Example Employee",
  department: "TECHNICAL",
  workDate: "2026-11-08",
  checkInAt: date,
  checkInDistanceM: 10,
  status: "ON_TIME",
  checkOutAt: null,
  hoursWorked: null,
  overrideReason: null,
  overriddenBy: null,
  overriddenAt: null,
} satisfies AttendanceRow;
export const warehouse = {
  id: warehouseId,
  name: "Example warehouse",
  address: "Example address",
  latitude: 30,
  longitude: 31,
  geofenceRadiusMeters: 150,
  managerId: null,
  isActive: true,
} satisfies WarehouseRow;
export const product = {
  id: productId,
  name: "Example cable",
  sku: "EX-CABLE",
  model: "EX-1",
  category: "ACCESSORY",
  description: null,
  lowStockThreshold: 10,
  isSerialized: false,
  isActive: true,
  totalStock: 12,
  isLowStock: false,
} satisfies ProductRow;
export const inactiveProduct = {
  ...product,
  isActive: false,
  totalStock: 0,
  isLowStock: true,
} satisfies ProductRow;
const idleAction = (): ActionState => ({ pending: false, error: null });
const idleForm = () => ({ ...idleAction(), fieldErrors: {} });
export const inactiveProducts = {
  data: { kind: "ready", value: { items: [inactiveProduct], total: 1, page: 1, pageSize: 20 } },
  filter: { isActive: false },
  capabilities: { create: true, edit: true, deactivate: true, reactivate: true },
  actions: { create: idleForm(), update: idleForm(), deactivate: idleAction() },
  reactivation: { pending: false, error: null },
  onFilterChange: () => {},
  onPageChange: () => {},
  onCreate: async () => {},
  onUpdate: async () => {},
  onDeactivate: async () => {},
  onReactivate: async () => {},
} satisfies ProductProps;
export const inventory = {
  id: "55555555-5555-4555-8555-555555555555",
  warehouseId,
  productId,
  quantity: 12,
  productName: product.name,
  warehouseName: warehouse.name,
} satisfies InventoryRow;
export const router = {
  id: "66666666-6666-4666-8666-666666666666",
  serialNumber: "EX-ROUTER-001",
  productId: "88888888-8888-4888-8888-888888888888",
  status: "AVAILABLE",
  physicalCondition: "SERVICEABLE",
  warehouseId,
  externalLocation: null,
  currentHolderType: "WAREHOUSE",
  currentHolderId: warehouseId,
  notes: null,
  createdAt: date,
  updatedAt: date,
  productName: "Example router SKU",
  warehouseName: warehouse.name,
} satisfies RouterRow;
export const ip = {
  id: "77777777-7777-4777-8777-777777777777",
  address: "192.0.2.1",
  status: "FREE",
  isArchived: false,
  customerId: null,
  notes: null,
  createdAt: date,
  updatedAt: date,
} satisfies IpRow;
export const pendingJob = {
  kind: "polling",
  job: { id: "example-job", status: "RUNNING", error: null },
} satisfies Job;
export const formError = {
  pending: false,
  error: null,
  fieldErrors: { notes: "Enter a justification." },
} satisfies Mutation<{ notes: string }>;
export const loadingEmployees = { kind: "loading" } satisfies Remote<Page<EmployeeRow>>;
export const emptyEmployees = { kind: "empty" } satisfies Remote<Page<EmployeeRow>>;
export const failedEmployees = {
  kind: "error",
  message: "Unable to load employees",
  retry: () => {},
} satisfies Remote<Page<EmployeeRow>>;
export const readyEmployees = {
  kind: "ready",
  value: { items: [employee], total: 1, page: 1, pageSize: 20 },
} satisfies Remote<Page<EmployeeRow>>;
export const adminEmployees = {
  create: true,
  edit: true,
  changeStatus: true,
  uploadPhoto: true,
} satisfies EmployeeCapabilities;
export const adminAttendance = {
  view: true,
  override: true,
  export: true,
} satisfies AttendanceCapabilities;
const emptyAttendanceState = () =>
  ({
    kind: "ready",
    value: {
      page: { items: [], total: 0, page: 1, pageSize: 20 },
      totals: { total: 0, onTime: 0, late: 0 },
    },
  }) satisfies AttendanceLoadState;
export const filteredAttendance = emptyAttendanceState();
export const emptyAttendance = emptyAttendanceState();
export const photoUnavailable = { photoUrl: null } satisfies EmployeePhotoProps;
export const photoUploadRetry = {
  employeeId,
  action: { pending: false, error: "Upload failed" },
  onRetryUpload: async (_id: string, _file: File) => {},
} satisfies CreatedEmployeePhotoRetry;
export const employeeAttendanceHistory = {
  data: filteredAttendance,
  filter: { status: "LATE" },
  capabilities: { view: true, override: true },
  override: idleForm(),
  onFilterChange: () => {},
  onPageChange: () => {},
  onOverride: async () => {},
} satisfies EmployeeAttendanceHistoryProps;
export const technicianIp = {
  read: true,
  create: false,
  edit: false,
  reserve: false,
  archive: false,
  history: false,
  import: false,
} satisfies IpCapabilities;
export const adjustment = {
  kind: "adjust",
  warehouseId,
  productId,
  newQuantity: 12,
  notes: "Physical count",
} satisfies InventoryForm;
export const technicianChoice = {
  id: employeeId,
  name: "Example Employee",
  role: "TECHNICIAN",
  status: "ACTIVE",
  isEligible: true,
  assignedWarehouseId: warehouseId,
} satisfies Lookup;
export const completedImport = {
  kind: "complete",
  job: {
    id: "example-import",
    status: "COMPLETED",
    error: null,
    inserted: 1,
    skipped: 0,
    errors: [],
    result: { total: 1, inserted: 1, skipped: 0, errors: [] },
  },
} satisfies Job;
export const movementHistory = {
  data: {
    kind: "ready",
    value: {
      items: [
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          warehouseId,
          productId,
          movementType: "INBOUND_SUPPLIER",
          quantity: 2,
          supplierName: "Example supplier",
          technician: null,
          responsibleUser: { id: employeeId, name: "Former employee" },
          notes: null,
          createdAt: date,
        },
        {
          id: "movement-2",
          warehouseId,
          productId,
          movementType: "OUTBOUND_TECHNICIAN",
          quantity: 1,
          supplierName: null,
          technician: { id: "former-tech", name: null },
          responsibleUser: { id: employeeId, name: "Former employee" },
          notes: null,
          createdAt: date,
        },
      ],
      total: 2,
      page: 1,
      pageSize: 20,
    },
  },
  filter: {},
  capabilities: { history: true },
  selected: null,
  onFilterChange: () => {},
  onPageChange: () => {},
  onSelect: () => {},
  onCloseDetail: () => {},
} satisfies MovementHistoryProps;
export const routerAudit = {
  routerId: router.id,
  canView: true,
  assignments: {
    kind: "ready",
    value: [
      {
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        routerId: router.id,
        holderType: "WAREHOUSE",
        warehouseId,
        customerId: null,
        assignedAt: date,
        releasedAt: null,
        technician: null,
        assignedByPerson: { id: employeeId, name: null },
        notes: null,
      },
      {
        id: "assignment-2",
        routerId: router.id,
        holderType: "TECHNICIAN",
        warehouseId: null,
        customerId: null,
        assignedAt: date,
        releasedAt: date,
        technician: { id: "former-tech", name: "Former technician" },
        assignedByPerson: { id: employeeId, name: null },
        notes: null,
      },
    ],
  },
  conditions: { kind: "empty" },
  statuses: { kind: "error", message: "Unable to load status history", retry: () => {} },
} satisfies RouterAuditProps;
export const managerSelector = {
  options: {
    kind: "ready",
    value: [
      { id: "admin", name: "Example admin", role: "ADMIN", status: "ACTIVE" },
      { id: "staff", name: "Example staff", role: "WAREHOUSE_STAFF", status: "ACTIVE" },
    ],
  },
  search: "",
  onSearchChange: (_search: string) => {},
  currentOnly: { id: "former", name: "Former manager", reason: "inactive" },
} satisfies ManagerSelector;
export const unresolvedManager = {
  ...managerSelector,
  options: { kind: "empty" },
  currentOnly: { id: "unknown", name: null, reason: "unresolved" },
} satisfies ManagerSelector;
export const loadingManagers = {
  ...managerSelector,
  options: { kind: "loading" },
} satisfies ManagerSelector;
export const failedManagers = {
  ...managerSelector,
  options: { kind: "error", message: "Unable to load managers", retry: () => {} },
} satisfies ManagerSelector;
export const unrelatedWarehouseEdit = {
  address: "Updated address",
} satisfies Partial<WarehouseForm>;
export const completedReport = {
  kind: "complete",
  job: { id: "example-report", status: "COMPLETED", error: null },
  download: {
    canDownload: true,
    action: { pending: false, error: "Download failed" },
    onDownload: async (_jobId: string) => {},
  },
} satisfies ReportJob;
export const movementValidation = {
  pending: false,
  error: null,
  fieldErrors: {
    newQuantity: "Enter a valid quantity",
    supplierName: "Enter a supplier",
    technicianId: "Choose a technician",
    fromWarehouseId: "Choose a source",
    toWarehouseId: "Choose a destination",
  },
} satisfies Mutation<InventoryForm>;
export const conflictingWarehouseForm = {
  pending: false,
  error: null,
  fieldErrors: { name: "Enter a name" },
  conflict: "Warehouse cannot be deactivated",
} satisfies Mutation<WarehouseForm>;
export const ipHistory = {
  ipId: ip.id,
  canView: true,
  data: {
    kind: "ready",
    value: [
      {
        id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        ipId: ip.id,
        fromStatus: "FREE",
        toStatus: "RESERVED",
        action: "RESERVE",
        reason: null,
        actorId: employeeId,
        createdAt: date,
      },
    ],
  },
} satisfies IpHistoryProps;
