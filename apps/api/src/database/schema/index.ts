import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  inet,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const ipImportRowOutcomes = pgTable(
  'ip_import_row_outcomes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    jobId: text('job_id').notNull(),
    rowNumber: integer('row_number').notNull(),
    outcome: text('outcome').notNull(),
    reason: text('reason'),
  },
  (table) => [uniqueIndex('ip_import_row_outcomes_job_row').on(table.jobId, table.rowNumber)],
);
import {
  DEPARTMENTS,
  USER_STATUSES,
  ATTENDANCE_STATUSES,
  ROUTER_STATUSES,
  ROUTER_HOLDER_TYPES,
  ROUTER_PHYSICAL_CONDITIONS,
  IP_STATUSES,
  IP_HISTORY_ACTIONS,
  CUSTOMER_STATUSES,
  TICKET_TYPES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  ASSIGNMENT_BATCH_TYPES,
  ASSIGNMENT_BATCH_STATUSES,
  ASSIGNMENT_SUGGESTION_STATUSES,
  type TechnicianBatchSnapshotDto,
  type AssignmentSuggestionScoreDetailsDto,
  type DevicePlatform,
} from '@alfahd/types';

export const roleEnum = pgEnum('role', ['ADMIN', 'WAREHOUSE_STAFF', 'CS', 'TECHNICIAN']);
export const departmentEnum = pgEnum('department', DEPARTMENTS);
export const userStatusEnum = pgEnum('user_status', USER_STATUSES);
export const attendanceStatusEnum = pgEnum('attendance_status', ATTENDANCE_STATUSES);

export const routerStatusEnum = pgEnum('router_status', ROUTER_STATUSES);
export const routerHolderTypeEnum = pgEnum('router_holder_type', ROUTER_HOLDER_TYPES);
export const routerPhysicalConditionEnum = pgEnum(
  'router_physical_condition',
  ROUTER_PHYSICAL_CONDITIONS,
);
export const ipStatusEnum = pgEnum('ip_status', IP_STATUSES);
export const ipHistoryActionEnum = pgEnum('ip_history_action', IP_HISTORY_ACTIONS);

export const customerStatusEnum = pgEnum('customer_status', CUSTOMER_STATUSES);
export const ticketTypeEnum = pgEnum('ticket_type', TICKET_TYPES);
export const ticketPriorityEnum = pgEnum('ticket_priority', TICKET_PRIORITIES);
export const ticketStatusEnum = pgEnum('ticket_status', TICKET_STATUSES);

export const assignmentBatchTypeEnum = pgEnum('assignment_batch_type', ASSIGNMENT_BATCH_TYPES);
export const assignmentBatchStatusEnum = pgEnum(
  'assignment_batch_status',
  ASSIGNMENT_BATCH_STATUSES,
);
export const assignmentSuggestionStatusEnum = pgEnum(
  'assignment_suggestion_status',
  ASSIGNMENT_SUGGESTION_STATUSES,
);

// ─── Auth & RBAC ────────────────────────────────────────────────────────────────

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 255 }).default('').notNull(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  passwordHash: varchar('password_hash', { length: 255 }).notNull(),
  role: roleEnum('role').notNull(),
  // OI-02: department as a Postgres ENUM pending client confirmation of the final
  // department taxonomy. Original schema spec (issue #6) called for VARCHAR until
  // OI-02 resolves; the enum was shipped in migration 0002 with the current values
  // from @alfahd/types DEPARTMENTS. If OI-02 changes the taxonomy, a new migration
  // is needed (enum values are not easily dropped in Postgres).
  // https://github.com/Marwan-Mamdouh/alfahd-ems/issues/6
  department: departmentEnum('department'),
  phone: varchar('phone', { length: 30 }),
  nationalId: varchar('national_id', { length: 30 }),
  hireDate: date('hire_date'),
  profilePhotoKey: varchar('profile_photo_key', { length: 255 }),
  status: userStatusEnum('status').default('ACTIVE').notNull(),
  assignedWarehouseId: uuid('assigned_warehouse_id').references(() => warehouses.id),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const employeeStatusHistory = pgTable(
  'employee_status_history',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => users.id),
    actorId: uuid('actor_id')
      .notNull()
      .references(() => users.id),
    previousStatus: userStatusEnum('previous_status').notNull(),
    status: userStatusEnum('status').notNull(),
    reason: text('reason').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('employee_status_history_employee_idx').on(t.employeeId, t.createdAt)],
);

export const attendanceRecords = pgTable(
  'attendance_records',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    workDate: date('work_date').notNull(),
    checkInAt: timestamp('check_in_at', { withTimezone: true }).notNull(),
    checkInLat: doublePrecision('check_in_lat').notNull(),
    checkInLng: doublePrecision('check_in_lng').notNull(),
    checkInDistanceM: doublePrecision('check_in_distance_m').notNull(),
    checkOutAt: timestamp('check_out_at', { withTimezone: true }),
    status: attendanceStatusEnum('status').notNull(),
    overrideReason: text('override_reason'),
    overriddenBy: uuid('overridden_by').references(() => users.id),
    overriddenAt: timestamp('overridden_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique('attendance_records_user_id_work_date_unique').on(t.userId, t.workDate),
    // Report generation filters by date range only (`work_date >= from AND
    // work_date <= to`); the composite (user_id, work_date) unique index cannot
    // serve that, so date-range reports would otherwise seq-scan the table.
    index('attendance_records_work_date_idx').on(t.workDate),
    check('check_in_lat_range', sql`${t.checkInLat} >= -90 AND ${t.checkInLat} <= 90`),
    check('check_in_lng_range', sql`${t.checkInLng} >= -180 AND ${t.checkInLng} <= 180`),
  ],
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Warehouse = typeof warehouses.$inferSelect;
export type NewWarehouse = typeof warehouses.$inferInsert;
export type AttendanceRecord = typeof attendanceRecords.$inferSelect;
export type NewAttendanceRecord = typeof attendanceRecords.$inferInsert;

// ─── Inventory ────────────────────────────────────────────────────────────────

export const warehouses = pgTable('warehouses', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 255 }).notNull(),
  address: varchar('address', { length: 255 }),
  gpsLat: doublePrecision('gps_lat'),
  gpsLng: doublePrecision('gps_lng'),
  // Per-warehouse geofence radius in metres. Attendance keeps using
  // ATTENDANCE_RADIUS_M for now; the column is exposed by the Warehouses API.
  geofenceRadiusMeters: integer('geofence_radius_meters').default(150).notNull(),
  // Deliberately not a FK: `users.assignedWarehouseId` already references this
  // table, and a back-reference would create a circular drizzle type inference.
  managerId: uuid('manager_id'),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Warehouse stock movement types (SOW 2.1.6).
export const stockMovementTypeEnum = pgEnum('stock_movement_type', [
  'INBOUND_SUPPLIER', // Receiving new stock from supplier (free-text supplier name)
  'OUTBOUND_TECHNICIAN', // Issuing equipment/accessories to technicians
  'RETURN_TECHNICIAN', // Unused or retrieved equipment returned to warehouse
  'TRANSFER_WAREHOUSE', // Transfer between multiple warehouses
  'ADJUSTMENT', // Discrepancy corrections from physical audits
]);

// 1. Catalog Products / Items
export const products = pgTable('products', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 255 }).notNull(),
  sku: varchar('sku', { length: 100 }).notNull().unique(),
  model: varchar('model', { length: 255 }).notNull(),
  category: varchar('category', { length: 100 }).notNull(),
  description: text('description'),
  lowStockThreshold: integer('low_stock_threshold').default(10).notNull(),
  isSerialized: boolean('is_serialized').default(false).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 2. Warehouse Stock Quantities
export const warehouseInventory = pgTable(
  'warehouse_inventory',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    warehouseId: uuid('warehouse_id')
      .references(() => warehouses.id, { onDelete: 'cascade' })
      .notNull(),
    productId: uuid('product_id')
      .references(() => products.id, { onDelete: 'cascade' })
      .notNull(),
    quantity: integer('quantity').default(0).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_inventory_warehouse_product').on(table.warehouseId, table.productId),
  ],
);

// 3. Stock Movement Audit Trail
export const stockMovements = pgTable(
  'stock_movements',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    productId: uuid('product_id')
      .references(() => products.id)
      .notNull(),
    warehouseId: uuid('warehouse_id')
      .references(() => warehouses.id)
      .notNull(),
    movementType: stockMovementTypeEnum('movement_type').notNull(),
    quantity: integer('quantity').notNull(),

    // Free-text supplier per SOW Section 6 (out of scope to have separate supplier entity)
    supplierName: varchar('supplier_name', { length: 255 }),

    technicianId: uuid('technician_id').references(() => users.id),
    responsibleUserId: uuid('responsible_user_id')
      .references(() => users.id)
      .notNull(),
    notes: text('notes'),

    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_stock_movements_warehouse').on(table.warehouseId),
    index('idx_stock_movements_product').on(table.productId),
  ],
);

export type Product = typeof products.$inferSelect;
export type NewProduct = typeof products.$inferInsert;

export interface ProductWithStock extends Product {
  totalStock: number;
  isLowStock: boolean;
}

export type WarehouseInventory = typeof warehouseInventory.$inferSelect;
export type NewWarehouseInventory = typeof warehouseInventory.$inferInsert;

export type StockMovement = typeof stockMovements.$inferSelect;
export type NewStockMovement = typeof stockMovements.$inferInsert;

// ─── Supply Chain: Routers & Custody (M2b) ────────────────────────────────────

export const routers = pgTable(
  'routers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    serialNumber: varchar('serial_number', { length: 100 }).notNull().unique(),
    productId: uuid('product_id')
      .references(() => products.id)
      .notNull(),
    status: routerStatusEnum('status').default('AVAILABLE').notNull(),
    physicalCondition: routerPhysicalConditionEnum('physical_condition')
      .default('SERVICEABLE')
      .notNull(),
    warehouseId: uuid('warehouse_id').references(() => warehouses.id),
    externalLocation: varchar('external_location', { length: 255 }),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_routers_warehouse').on(table.warehouseId),
    index('idx_routers_product').on(table.productId),
    index('idx_routers_status').on(table.status),
    index('idx_routers_physical_condition').on(table.physicalCondition),
  ],
);

export const routerAssignments = pgTable(
  'router_assignments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    routerId: uuid('router_id')
      .references(() => routers.id)
      .notNull(),
    holderType: routerHolderTypeEnum('holder_type').notNull(),
    warehouseId: uuid('warehouse_id').references(() => warehouses.id),
    technicianId: uuid('technician_id').references(() => users.id),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'restrict' }),
    assignedAt: timestamp('assigned_at', { withTimezone: true }).defaultNow().notNull(),
    releasedAt: timestamp('released_at', { withTimezone: true }),
    assignedBy: uuid('assigned_by')
      .references(() => users.id)
      .notNull(),
    notes: text('notes'),
  },
  (table) => [
    index('idx_router_assignments_router').on(table.routerId),
    index('idx_router_assignments_technician').on(table.technicianId),
    index('idx_router_assignments_warehouse').on(table.warehouseId),
    index('idx_router_assignments_customer').on(table.customerId),
    // Enforce AT MOST ONE active custody assignment per router (partial unique index)
    uniqueIndex('idx_router_active_assignment')
      .on(table.routerId)
      .where(sql`${table.releasedAt} IS NULL`),
  ],
);

export const routerConditionHistory = pgTable(
  'router_condition_history',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    routerId: uuid('router_id')
      .references(() => routers.id)
      .notNull(),
    fromCondition: routerPhysicalConditionEnum('from_condition').notNull(),
    toCondition: routerPhysicalConditionEnum('to_condition').notNull(),
    fromWarehouseId: uuid('from_warehouse_id').references(() => warehouses.id),
    toWarehouseId: uuid('to_warehouse_id').references(() => warehouses.id),
    externalLocation: varchar('external_location', { length: 255 }),
    reason: text('reason').notNull(),
    changedBy: uuid('changed_by')
      .references(() => users.id)
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_router_condition_history_router').on(table.routerId)],
);

export const routerStatusHistory = pgTable(
  'router_status_history',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    routerId: uuid('router_id')
      .references(() => routers.id)
      .notNull(),
    fromStatus: routerStatusEnum('from_status').notNull(),
    toStatus: routerStatusEnum('to_status').notNull(),
    reason: text('reason').notNull(),
    changedBy: uuid('changed_by')
      .references(() => users.id)
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_router_status_history_router').on(table.routerId),
    index('idx_router_status_history_changed_by').on(table.changedBy),
  ],
);

// ─── Supply Chain: IP Address Management (M2b) ────────────────────────────────

export const ipAddresses = pgTable(
  'ip_addresses',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    address: inet('address').notNull().unique(),
    status: ipStatusEnum('status').default('FREE').notNull(),
    isArchived: boolean('is_archived').default(false).notNull(),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'restrict' }),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_ip_addresses_status').on(table.status),
    index('idx_ip_addresses_is_archived').on(table.isArchived),
    check(
      'ip_addresses_ipv4_host_check',
      sql`family(${table.address}) = 4 AND masklen(${table.address}) = 32`,
    ),
    check(
      'ip_addresses_not_archived_reserved_check',
      sql`NOT (${table.isArchived} = true AND ${table.status} = 'RESERVED')`,
    ),
  ],
);

export const ipHistory = pgTable(
  'ip_history',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ipId: uuid('ip_id')
      .references(() => ipAddresses.id)
      .notNull(),
    fromStatus: ipStatusEnum('from_status').notNull(),
    toStatus: ipStatusEnum('to_status').notNull(),
    action: ipHistoryActionEnum('action').notNull(),
    reason: text('reason'),
    metadataBefore: jsonb('metadata_before').$type<Record<string, unknown> | null>(),
    metadataAfter: jsonb('metadata_after').$type<Record<string, unknown> | null>(),
    actorId: uuid('actor_id')
      .references(() => users.id)
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_ip_history_ip').on(table.ipId),
    index('idx_ip_history_actor').on(table.actorId),
  ],
);

export type Router = typeof routers.$inferSelect;
export type NewRouter = typeof routers.$inferInsert;

export type RouterAssignment = typeof routerAssignments.$inferSelect;
export type NewRouterAssignment = typeof routerAssignments.$inferInsert;

export type RouterConditionHistory = typeof routerConditionHistory.$inferSelect;
export type NewRouterConditionHistory = typeof routerConditionHistory.$inferInsert;

export type RouterStatusHistory = typeof routerStatusHistory.$inferSelect;
export type NewRouterStatusHistory = typeof routerStatusHistory.$inferInsert;

export type IpAddress = typeof ipAddresses.$inferSelect;
export type NewIpAddress = typeof ipAddresses.$inferInsert;

export type IpHistory = typeof ipHistory.$inferSelect;
export type NewIpHistory = typeof ipHistory.$inferInsert;

// ─── Operations: Customer Stub & Ticket Core (M3a) ────────────────────────────

export const customers = pgTable(
  'customers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 255 }).notNull(),
    phone: varchar('phone', { length: 50 }).notNull(),
    address: varchar('address', { length: 255 }).notNull(),
    nationalId: varchar('national_id', { length: 30 }),
    subscriptionPlan: varchar('subscription_plan', { length: 100 }),
    gpsLat: doublePrecision('gps_lat'),
    gpsLng: doublePrecision('gps_lng'),
    status: customerStatusEnum('status').default('ACTIVE').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_customers_status').on(table.status),
    index('idx_customers_phone').on(table.phone),
    uniqueIndex('idx_customers_national_id_unique')
      .on(table.nationalId)
      .where(sql`${table.nationalId} IS NOT NULL`),
    check(
      'customers_gps_lat_range',
      sql`${table.gpsLat} IS NULL OR (${table.gpsLat} >= -90 AND ${table.gpsLat} <= 90)`,
    ),
    check(
      'customers_gps_lng_range',
      sql`${table.gpsLng} IS NULL OR (${table.gpsLng} >= -180 AND ${table.gpsLng} <= 180)`,
    ),
    check(
      'customers_active_requires_gps',
      sql`${table.status} != 'ACTIVE' OR (${table.gpsLat} IS NOT NULL AND ${table.gpsLng} IS NOT NULL)`,
    ),
  ],
);

export const tickets = pgTable(
  'tickets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ticketNumber: varchar('ticket_number', { length: 50 }).notNull(),
    customerId: uuid('customer_id')
      .references(() => customers.id, { onDelete: 'restrict' })
      .notNull(),
    type: ticketTypeEnum('type').notNull(),
    priority: ticketPriorityEnum('priority').default('MEDIUM').notNull(),
    status: ticketStatusEnum('status').default('PENDING').notNull(),
    description: text('description').notNull(),
    assignedTechnicianId: uuid('assigned_technician_id').references(() => users.id),
    assignedRouterId: uuid('assigned_router_id').references(() => routers.id),
    assignedIpId: uuid('assigned_ip_id').references(() => ipAddresses.id),
    assignedAt: timestamp('assigned_at', { withTimezone: true }),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancellationReason: text('cancellation_reason'),
    cancelledBy: uuid('cancelled_by').references(() => users.id),
    customerRating: integer('customer_rating'),
    ratingFeedback: text('rating_feedback'),
    ratedBy: uuid('rated_by').references(() => users.id),
    ratedAt: timestamp('rated_at', { withTimezone: true }),
    createdByUserId: uuid('created_by_user_id')
      .references(() => users.id)
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_tickets_number').on(table.ticketNumber),
    index('idx_tickets_customer').on(table.customerId),
    index('idx_tickets_status').on(table.status),
    index('idx_tickets_technician').on(table.assignedTechnicianId),
    index('idx_tickets_type').on(table.type),
    index('idx_tickets_created_at').on(table.createdAt),
    check(
      'tickets_customer_rating_range',
      sql`${table.customerRating} IS NULL OR (${table.customerRating} >= 1 AND ${table.customerRating} <= 5)`,
    ),
  ],
);

export const ticketStatusHistory = pgTable(
  'ticket_status_history',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ticketId: uuid('ticket_id')
      .references(() => tickets.id, { onDelete: 'cascade' })
      .notNull(),
    fromStatus: ticketStatusEnum('from_status').notNull(),
    toStatus: ticketStatusEnum('to_status').notNull(),
    changedBy: uuid('changed_by')
      .references(() => users.id)
      .notNull(),
    reason: text('reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_ticket_status_history_ticket').on(table.ticketId),
    index('idx_ticket_status_history_created').on(table.createdAt),
  ],
);

export const ticketPhotos = pgTable(
  'ticket_photos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ticketId: uuid('ticket_id')
      .references(() => tickets.id, { onDelete: 'cascade' })
      .notNull(),
    photoUrl: text('photo_url').notNull(),
    storageKey: text('storage_key').notNull(),
    mimeType: varchar('mime_type', { length: 100 }),
    sizeBytes: integer('size_bytes'),
    uploadedBy: uuid('uploaded_by')
      .references(() => users.id)
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_ticket_photos_ticket').on(table.ticketId)],
);

export type Customer = typeof customers.$inferSelect;
export type NewCustomer = typeof customers.$inferInsert;

export type Ticket = typeof tickets.$inferSelect;
export type NewTicket = typeof tickets.$inferInsert;

export type TicketStatusHistory = typeof ticketStatusHistory.$inferSelect;
export type NewTicketStatusHistory = typeof ticketStatusHistory.$inferInsert;

export type TicketPhoto = typeof ticketPhotos.$inferSelect;
export type NewTicketPhoto = typeof ticketPhotos.$inferInsert;

// ─── Dispatch & Morning Batch (M3b) ───────────────────────────────────────────

export const systemSettings = pgTable('system_settings', {
  id: uuid('id').primaryKey().defaultRandom(),
  key: varchar('key', { length: 100 }).notNull().unique(),
  value: jsonb('value').$type<Record<string, unknown>>().notNull(),
  updatedBy: uuid('updated_by').references(() => users.id),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const systemSettingHistory = pgTable(
  'system_setting_history',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    settingKey: varchar('setting_key', { length: 100 }).notNull(),
    previousValue: jsonb('previous_value').$type<Record<string, unknown> | null>(),
    newValue: jsonb('new_value').$type<Record<string, unknown>>().notNull(),
    changedBy: uuid('changed_by')
      .references(() => users.id)
      .notNull(),
    reason: text('reason').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_system_setting_history_key').on(table.settingKey, table.createdAt)],
);

export const assignmentBatches = pgTable(
  'assignment_batches',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    type: assignmentBatchTypeEnum('type').notNull(),
    status: assignmentBatchStatusEnum('status').default('DRAFT').notNull(),
    runDate: date('run_date').notNull(),
    triggeredBy: uuid('triggered_by').references(() => users.id),
    technicianSnapshots: jsonb('technician_snapshots')
      .$type<Record<string, TechnicianBatchSnapshotDto>>()
      .default(sql`'{}'::jsonb`)
      .notNull(),
    unplacedTicketIds: jsonb('unplaced_ticket_ids')
      .$type<string[]>()
      .default(sql`'[]'::jsonb`)
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_assignment_batches_type_run_date').on(table.type, table.runDate),
    index('idx_assignment_batches_status').on(table.status),
  ],
);

export const assignmentSuggestions = pgTable(
  'assignment_suggestions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    batchId: uuid('batch_id')
      .references(() => assignmentBatches.id, { onDelete: 'cascade' })
      .notNull(),
    ticketId: uuid('ticket_id')
      .references(() => tickets.id)
      .notNull(),
    suggestedTechnicianId: uuid('suggested_technician_id')
      .references(() => users.id)
      .notNull(),
    confirmedTechnicianId: uuid('confirmed_technician_id').references(() => users.id),
    status: assignmentSuggestionStatusEnum('status').default('PROPOSED').notNull(),
    scoreDetails: jsonb('score_details').$type<AssignmentSuggestionScoreDetailsDto>().notNull(),
    overrideReason: text('override_reason'),
    decidedBy: uuid('decided_by').references(() => users.id),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_assignment_suggestions_batch').on(table.batchId),
    index('idx_assignment_suggestions_ticket').on(table.ticketId),
    index('idx_assignment_suggestions_suggested_tech').on(table.suggestedTechnicianId),
    uniqueIndex('idx_assignment_suggestions_one_proposed_per_ticket')
      .on(table.ticketId)
      .where(sql`${table.status} = 'PROPOSED'`),
  ],
);

export type SystemSetting = typeof systemSettings.$inferSelect;
export type NewSystemSetting = typeof systemSettings.$inferInsert;

export type SystemSettingHistory = typeof systemSettingHistory.$inferSelect;
export type NewSystemSettingHistory = typeof systemSettingHistory.$inferInsert;

export type AssignmentBatch = typeof assignmentBatches.$inferSelect;
export type NewAssignmentBatch = typeof assignmentBatches.$inferInsert;

export type AssignmentSuggestion = typeof assignmentSuggestions.$inferSelect;
export type NewAssignmentSuggestion = typeof assignmentSuggestions.$inferInsert;

// ─── Tracking & Push Notifications (M3c) ──────────────────────────────────────

export const technicianLocations = pgTable(
  'technician_locations',
  {
    technicianId: uuid('technician_id')
      .primaryKey()
      .references(() => users.id),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    accuracyM: doublePrecision('accuracy_m'),
    activeTicketId: uuid('active_ticket_id').references(() => tickets.id, { onDelete: 'set null' }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check('technician_locations_lat_range', sql`${table.lat} >= -90 AND ${table.lat} <= 90`),
    check('technician_locations_lng_range', sql`${table.lng} >= -180 AND ${table.lng} <= 180`),
    check(
      'technician_locations_accuracy_non_negative',
      sql`${table.accuracyM} IS NULL OR ${table.accuracyM} >= 0`,
    ),
  ],
);

export const ticketRoutes = pgTable(
  'ticket_routes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    technicianId: uuid('technician_id')
      .references(() => users.id)
      .notNull(),
    ticketId: uuid('ticket_id').references(() => tickets.id, { onDelete: 'set null' }),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_ticket_routes_ticket_recorded_at').on(table.ticketId, table.recordedAt),
    index('idx_ticket_routes_technician_recorded_at').on(table.technicianId, table.recordedAt),
    index('idx_ticket_routes_recorded_at').on(table.recordedAt),
    check('ticket_routes_lat_range', sql`${table.lat} >= -90 AND ${table.lat} <= 90`),
    check('ticket_routes_lng_range', sql`${table.lng} >= -180 AND ${table.lng} <= 180`),
  ],
);

export const deviceTokens = pgTable(
  'device_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .references(() => users.id)
      .notNull(),
    deviceId: varchar('device_id', { length: 128 }).notNull(),
    token: text('token').notNull(),
    platform: varchar('platform', { length: 20 })
      .$type<DevicePlatform>()
      .default('ANDROID')
      .notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique('device_tokens_user_id_device_id_unique').on(table.userId, table.deviceId),
    index('idx_device_tokens_token').on(table.token),
    index('idx_device_tokens_user_active').on(table.userId, table.isActive),
  ],
);

export type TechnicianLocation = typeof technicianLocations.$inferSelect;
export type NewTechnicianLocation = typeof technicianLocations.$inferInsert;

export type TicketRoute = typeof ticketRoutes.$inferSelect;
export type NewTicketRoute = typeof ticketRoutes.$inferInsert;

export type DeviceToken = typeof deviceTokens.$inferSelect;
export type NewDeviceToken = typeof deviceTokens.$inferInsert;
