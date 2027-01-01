import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { eq } from 'drizzle-orm';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { createPgliteTestDb, type PgliteTestDb } from '../../../test/helpers/pglite-db.js';
import {
  assignmentBatches,
  assignmentSuggestions,
  customers,
  deviceTokens,
  ipAddresses,
  ipHistory,
  products,
  routerAssignments,
  routers,
  routerStatusHistory,
  systemSettingHistory,
  systemSettings,
  technicianLocations,
  ticketPhotos,
  ticketRoutes,
  ticketStatusHistory,
  tickets,
  users,
} from './index.js';

describe('routerStatusHistory schema and database constraints', () => {
  it('defines the routerStatusHistory table with required audit columns', () => {
    const config = getTableConfig(routerStatusHistory);

    expect(config.name).toBe('router_status_history');
    const columnNames = config.columns.map((c) => c.name);
    expect(columnNames).toContain('id');
    expect(columnNames).toContain('router_id');
    expect(columnNames).toContain('from_status');
    expect(columnNames).toContain('to_status');
    expect(columnNames).toContain('reason');
    expect(columnNames).toContain('changed_by');
    expect(columnNames).toContain('created_at');
  });

  it('declares router_status_history in migration 0005_m2b_supply_routers_ip.sql', () => {
    const migrationPath = path.resolve(
      __dirname,
      '../../../drizzle/0005_m2b_supply_routers_ip.sql',
    );
    const sqlContent = fs.readFileSync(migrationPath, 'utf8');

    expect(sqlContent).toContain('CREATE TABLE "router_status_history"');
    expect(sqlContent).toContain('"from_status" "router_status" NOT NULL');
    expect(sqlContent).toContain('"to_status" "router_status" NOT NULL');
    expect(sqlContent).toContain('"reason" text NOT NULL');
    expect(sqlContent).toContain('"changed_by" uuid NOT NULL');
  });

  it('records router_status_history in 0005_snapshot.json', () => {
    const snapshotPath = path.resolve(__dirname, '../../../drizzle/meta/0005_snapshot.json');
    const snapshotJson = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
    const statusTable = snapshotJson.tables['public.router_status_history'];

    expect(statusTable).toBeDefined();
    expect(statusTable.columns.from_status).toBeDefined();
    expect(statusTable.columns.to_status).toBeDefined();
    expect(statusTable.columns.reason).toBeDefined();
    expect(statusTable.columns.changed_by).toBeDefined();
  });
});

describe('ipAddresses schema and database constraints', () => {
  it('defines the ip_addresses_ipv4_host_check and ip_addresses_not_archived_reserved_check constraints on ipAddresses table', () => {
    const config = getTableConfig(ipAddresses);

    expect(config.checks).toBeDefined();
    const hostCheck = config.checks.find((c) => c.name === 'ip_addresses_ipv4_host_check');
    expect(hostCheck).toBeDefined();

    const notArchivedReservedCheck = config.checks.find(
      (c) => c.name === 'ip_addresses_not_archived_reserved_check',
    );
    expect(notArchivedReservedCheck).toBeDefined();
  });

  it('enforces IPv4 host-only INET values and no archived RESERVED in migration 0005_m2b_supply_routers_ip.sql', () => {
    const migrationPath = path.resolve(
      __dirname,
      '../../../drizzle/0005_m2b_supply_routers_ip.sql',
    );
    const sqlContent = fs.readFileSync(migrationPath, 'utf8');

    expect(sqlContent).toContain(
      'CONSTRAINT "ip_addresses_ipv4_host_check" CHECK (family("ip_addresses"."address") = 4 AND masklen("ip_addresses"."address") = 32)',
    );
    expect(sqlContent).toContain('CONSTRAINT "ip_addresses_address_unique" UNIQUE("address")');
    expect(sqlContent).toContain(
      'CONSTRAINT "ip_addresses_not_archived_reserved_check" CHECK (NOT ("ip_addresses"."is_archived" = true AND "ip_addresses"."status" = \'RESERVED\'))',
    );
  });

  it('records ip_addresses_ipv4_host_check and ip_addresses_not_archived_reserved_check in 0005_snapshot.json', () => {
    const snapshotPath = path.resolve(__dirname, '../../../drizzle/meta/0005_snapshot.json');
    const snapshotJson = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
    const ipTable = snapshotJson.tables['public.ip_addresses'];

    expect(ipTable).toBeDefined();
    expect(ipTable.checkConstraints).toBeDefined();
    expect(ipTable.checkConstraints.ip_addresses_ipv4_host_check).toBeDefined();
    expect(ipTable.checkConstraints.ip_addresses_ipv4_host_check.value).toBe(
      'family("ip_addresses"."address") = 4 AND masklen("ip_addresses"."address") = 32',
    );
    expect(ipTable.checkConstraints.ip_addresses_not_archived_reserved_check).toBeDefined();
    expect(ipTable.checkConstraints.ip_addresses_not_archived_reserved_check.value).toBe(
      'NOT ("ip_addresses"."is_archived" = true AND "ip_addresses"."status" = \'RESERVED\')',
    );
  });
});

describe('ipHistory schema and audit columns', () => {
  it('defines the ipHistory table with metadata_before and metadata_after columns', () => {
    const config = getTableConfig(ipHistory);
    expect(config.name).toBe('ip_history');
    const columnNames = config.columns.map((c) => c.name);
    expect(columnNames).toContain('id');
    expect(columnNames).toContain('ip_id');
    expect(columnNames).toContain('from_status');
    expect(columnNames).toContain('to_status');
    expect(columnNames).toContain('action');
    expect(columnNames).toContain('reason');
    expect(columnNames).toContain('metadata_before');
    expect(columnNames).toContain('metadata_after');
    expect(columnNames).toContain('actor_id');
    expect(columnNames).toContain('created_at');
  });

  it('declares metadata_before and metadata_after in migration 0005_m2b_supply_routers_ip.sql', () => {
    const migrationPath = path.resolve(
      __dirname,
      '../../../drizzle/0005_m2b_supply_routers_ip.sql',
    );
    const sqlContent = fs.readFileSync(migrationPath, 'utf8');

    expect(sqlContent).toContain('CREATE TABLE "ip_history"');
    expect(sqlContent).toContain('"metadata_before" jsonb');
    expect(sqlContent).toContain('"metadata_after" jsonb');
  });

  it('records metadata_before and metadata_after in 0005_snapshot.json', () => {
    const snapshotPath = path.resolve(__dirname, '../../../drizzle/meta/0005_snapshot.json');
    const snapshotJson = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
    const historyTable = snapshotJson.tables['public.ip_history'];

    expect(historyTable).toBeDefined();
    expect(historyTable.columns.metadata_before).toBeDefined();
    expect(historyTable.columns.metadata_before.type).toBe('jsonb');
    expect(historyTable.columns.metadata_after).toBeDefined();
    expect(historyTable.columns.metadata_after.type).toBe('jsonb');
  });
});

describe('Phase 3 and M4a schema and linear migrations (M3a -> M3b -> M3c -> M4a)', () => {
  const drizzleDir = path.resolve(__dirname, '../../../drizzle');

  it('orders Phase 3 and M4a migrations linearly after 0009_mighty_domino in _journal.json', () => {
    const journalPath = path.resolve(drizzleDir, 'meta/_journal.json');
    const journal = JSON.parse(fs.readFileSync(journalPath, 'utf8'));
    const tags = journal.entries.map((e: { tag: string }) => e.tag);

    const idx0009 = tags.indexOf('0009_mighty_domino');
    expect(idx0009).toBeGreaterThanOrEqual(0);
    expect(tags.slice(idx0009)).toEqual([
      '0009_mighty_domino',
      '0010_m3a_ticket_core',
      '0011_m3b_morning_batch_dispatch',
      '0012_m3c_tracking_notifications',
      '0013_m4a_customer_reconciliation',
    ]);
  });

  it('defines M3a migration history and M4a customer extensions with ON DELETE restrict FKs', () => {
    const customerConfig = getTableConfig(customers);
    const customerCols = customerConfig.columns.map((c) => c.name);
    expect(customerCols).toEqual([
      'id',
      'name',
      'phone',
      'address',
      'national_id',
      'subscription_plan',
      'gps_lat',
      'gps_lng',
      'status',
      'created_at',
      'updated_at',
    ]);
    expect(customerCols).not.toContain('billing_account_id');
    expect(customerCols).not.toContain('contract_start');

    const nationalIdUnique = customerConfig.indexes.find(
      (idx) => idx.config.name === 'idx_customers_national_id_unique',
    );
    expect(nationalIdUnique).toBeDefined();
    expect(nationalIdUnique?.config.unique).toBe(true);
    expect(customerConfig.checks.some((c) => c.name === 'customers_active_requires_gps')).toBe(
      true,
    );

    const ticketConfig = getTableConfig(tickets);
    expect(ticketConfig.columns.map((c) => c.name)).toContain('customer_id');
    const ticketCustomerFk = ticketConfig.foreignKeys.find(
      (fk) => fk.reference().foreignTable === customers,
    );
    expect(ticketCustomerFk).toBeDefined();
    expect(ticketCustomerFk?.onDelete).toBe('restrict');

    const ipConfig = getTableConfig(ipAddresses);
    const ipCustomerFk = ipConfig.foreignKeys.find(
      (fk) => fk.reference().foreignTable === customers,
    );
    expect(ipCustomerFk).toBeDefined();
    expect(ipCustomerFk?.onDelete).toBe('restrict');

    const routerAssignmentConfig = getTableConfig(routerAssignments);
    const raCustomerCol = routerAssignmentConfig.columns.find((c) => c.name === 'customer_id');
    expect(raCustomerCol).toBeDefined();
    expect(raCustomerCol?.notNull).toBe(false);
    const raCustomerFk = routerAssignmentConfig.foreignKeys.find(
      (fk) => fk.reference().foreignTable === customers,
    );
    expect(raCustomerFk).toBeDefined();
    expect(raCustomerFk?.onDelete).toBe('restrict');

    const historyConfig = getTableConfig(ticketStatusHistory);
    expect(historyConfig.name).toBe('ticket_status_history');
    expect(historyConfig.columns.map((c) => c.name)).toEqual([
      'id',
      'ticket_id',
      'from_status',
      'to_status',
      'changed_by',
      'reason',
      'created_at',
    ]);

    const photoConfig = getTableConfig(ticketPhotos);
    expect(photoConfig.name).toBe('ticket_photos');
    expect(photoConfig.columns.map((c) => c.name)).toEqual([
      'id',
      'ticket_id',
      'photo_url',
      'storage_key',
      'mime_type',
      'size_bytes',
      'uploaded_by',
      'created_at',
    ]);

    const m3aSql = fs.readFileSync(path.resolve(drizzleDir, '0010_m3a_ticket_core.sql'), 'utf8');
    expect(m3aSql).toContain('CREATE TABLE "customers"');
    expect(m3aSql).toContain('CREATE TABLE "tickets"');
    expect(m3aSql).toContain('CREATE TABLE "ticket_status_history"');
    expect(m3aSql).toContain('CREATE TABLE "ticket_photos"');
    expect(m3aSql).toContain('ALTER TABLE "router_assignments" ADD COLUMN "customer_id" uuid;');
    expect(m3aSql).not.toContain('REFERENCES "public"."customers"');

    const snap0010 = JSON.parse(
      fs.readFileSync(path.resolve(drizzleDir, 'meta/0010_snapshot.json'), 'utf8'),
    );
    expect(snap0010.tables['public.customers']).toBeDefined();
    expect(snap0010.tables['public.tickets'].indexes.idx_tickets_customer).toBeDefined();
    expect(snap0010.tables['public.router_assignments'].columns.customer_id.notNull).toBe(false);
  });

  it('defines M3b dispatch tables and partial unique index on PROPOSED suggestions', () => {
    expect(getTableConfig(systemSettings).name).toBe('system_settings');
    expect(getTableConfig(systemSettingHistory).name).toBe('system_setting_history');
    expect(getTableConfig(assignmentBatches).name).toBe('assignment_batches');

    const suggestionConfig = getTableConfig(assignmentSuggestions);
    expect(suggestionConfig.name).toBe('assignment_suggestions');
    const partialUnique = suggestionConfig.indexes.find(
      (idx) => idx.config.name === 'idx_assignment_suggestions_one_proposed_per_ticket',
    );
    expect(partialUnique).toBeDefined();
    expect(partialUnique?.config.unique).toBe(true);

    const m3bSql = fs.readFileSync(
      path.resolve(drizzleDir, '0011_m3b_morning_batch_dispatch.sql'),
      'utf8',
    );
    expect(m3bSql).toContain('CREATE TABLE "system_settings"');
    expect(m3bSql).toContain('CREATE TABLE "system_setting_history"');
    expect(m3bSql).toContain('CREATE TABLE "assignment_batches"');
    expect(m3bSql).toContain('CREATE TABLE "assignment_suggestions"');
    expect(m3bSql).toContain(
      'CREATE UNIQUE INDEX "idx_assignment_suggestions_one_proposed_per_ticket" ON "assignment_suggestions" USING btree ("ticket_id") WHERE "assignment_suggestions"."status" = \'PROPOSED\'',
    );

    const snap0011 = JSON.parse(
      fs.readFileSync(path.resolve(drizzleDir, 'meta/0011_snapshot.json'), 'utf8'),
    );
    expect(snap0011.tables['public.system_settings']).toBeDefined();
    expect(snap0011.tables['public.assignment_batches']).toBeDefined();
    expect(
      snap0011.tables['public.assignment_suggestions'].indexes
        .idx_assignment_suggestions_one_proposed_per_ticket.where,
    ).toBe('"assignment_suggestions"."status" = \'PROPOSED\'');
  });

  it('defines M3c tracking and device_tokens tables with required indexes and uniqueness', () => {
    expect(getTableConfig(technicianLocations).name).toBe('technician_locations');

    const routesConfig = getTableConfig(ticketRoutes);
    expect(routesConfig.name).toBe('ticket_routes');
    expect(routesConfig.indexes.map((i) => i.config.name)).toEqual(
      expect.arrayContaining([
        'idx_ticket_routes_ticket_recorded_at',
        'idx_ticket_routes_technician_recorded_at',
        'idx_ticket_routes_recorded_at',
      ]),
    );

    const tokenConfig = getTableConfig(deviceTokens);
    expect(tokenConfig.name).toBe('device_tokens');
    expect(
      tokenConfig.uniqueConstraints.some(
        (u) => u.name === 'device_tokens_user_id_device_id_unique',
      ),
    ).toBe(true);
    expect(tokenConfig.indexes.map((i) => i.config.name)).toContain('idx_device_tokens_token');

    const m3cSql = fs.readFileSync(
      path.resolve(drizzleDir, '0012_m3c_tracking_notifications.sql'),
      'utf8',
    );
    expect(m3cSql).toContain('CREATE TABLE "technician_locations"');
    expect(m3cSql).toContain('CREATE TABLE "ticket_routes"');
    expect(m3cSql).toContain('CREATE TABLE "device_tokens"');
    expect(m3cSql).toContain(
      'CONSTRAINT "device_tokens_user_id_device_id_unique" UNIQUE("user_id","device_id")',
    );

    const snap0012 = JSON.parse(
      fs.readFileSync(path.resolve(drizzleDir, 'meta/0012_snapshot.json'), 'utf8'),
    );
    expect(snap0012.tables['public.technician_locations']).toBeDefined();
    expect(snap0012.tables['public.ticket_routes']).toBeDefined();
    expect(snap0012.tables['public.device_tokens']).toBeDefined();
  });
});

function extractPgError(error: unknown): { code?: string; constraint?: string } {
  let current: unknown = error;
  while (current && typeof current === 'object') {
    const candidate = current as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (typeof candidate.code === 'string') {
      return {
        code: candidate.code,
        constraint: typeof candidate.constraint === 'string' ? candidate.constraint : undefined,
      };
    }
    current = candidate.cause;
  }
  return {};
}

async function expectPgError(
  operation: () => Promise<unknown>,
  expectedCode: string,
  expectedConstraint?: string,
): Promise<void> {
  let caught: unknown;
  try {
    await operation();
  } catch (err) {
    caught = err;
  }
  const pgError = extractPgError(caught);
  expect(pgError.code).toBe(expectedCode);
  if (expectedConstraint) {
    expect(pgError.constraint).toBe(expectedConstraint);
  }
}

describe('M4a customer reconciliation DB constraints (PGLite)', () => {
  let testDb: PgliteTestDb;

  const USER_ID = '10000000-0000-4000-8000-000000000010';
  const PRODUCT_ID = '20000000-0000-4000-8000-000000000010';
  const ROUTER_ID = '30000000-0000-4000-8000-000000000010';
  const CUSTOMER_ID = '40000000-0000-4000-8000-000000000010';
  const MISSING_CUSTOMER_ID = '49999999-0000-4000-8000-000000000099';

  beforeAll(async () => {
    testDb = await createPgliteTestDb();
  });

  beforeEach(async () => {
    await testDb.reset();
    await testDb.db.insert(users).values({
      id: USER_ID,
      name: 'Admin',
      email: 'm4a-admin@test.local',
      passwordHash: 'hash',
      role: 'ADMIN',
    });
    await testDb.db.insert(products).values({
      id: PRODUCT_ID,
      name: 'Router Model',
      sku: 'SKU-M4A-1',
      model: 'M4A',
      category: 'Routers',
      isSerialized: true,
    });
    await testDb.db.insert(routers).values({
      id: ROUTER_ID,
      serialNumber: 'SN-M4A-001',
      productId: PRODUCT_ID,
    });
  });

  afterAll(async () => {
    await testDb?.close();
  });

  it('enforces customers_active_requires_gps check for ACTIVE customers while allowing null GPS for SUSPENDED/INACTIVE', async () => {
    await expectPgError(
      () =>
        testDb.db.insert(customers).values({
          name: 'No Lat Active',
          phone: '+201000000001',
          address: 'Cairo',
          gpsLat: null,
          gpsLng: 31.23,
          status: 'ACTIVE',
        }),
      '23514',
      'customers_active_requires_gps',
    );

    await expectPgError(
      () =>
        testDb.db.insert(customers).values({
          name: 'No Lng Active',
          phone: '+201000000002',
          address: 'Cairo',
          gpsLat: 30.04,
          gpsLng: null,
          status: 'ACTIVE',
        }),
      '23514',
      'customers_active_requires_gps',
    );

    const inserted = await testDb.db
      .insert(customers)
      .values([
        {
          name: 'Suspended No GPS',
          phone: '+201000000003',
          address: 'Giza',
          gpsLat: null,
          gpsLng: null,
          status: 'SUSPENDED',
        },
        {
          name: 'Inactive No GPS',
          phone: '+201000000004',
          address: 'Alex',
          gpsLat: null,
          gpsLng: null,
          status: 'INACTIVE',
        },
      ])
      .returning({ id: customers.id });
    expect(inserted).toHaveLength(2);
  });

  it('enforces partial unique index on non-null national_id while allowing multiple NULLs', async () => {
    await testDb.db.insert(customers).values([
      {
        name: 'Null National ID 1',
        phone: '+201000000011',
        address: 'Cairo',
        gpsLat: 30.04,
        gpsLng: 31.23,
        nationalId: null,
      },
      {
        name: 'Null National ID 2',
        phone: '+201000000012',
        address: 'Cairo',
        gpsLat: 30.05,
        gpsLng: 31.24,
        nationalId: null,
      },
      {
        name: 'With National ID',
        phone: '+201000000013',
        address: 'Cairo',
        gpsLat: 30.06,
        gpsLng: 31.25,
        nationalId: '29501011234567',
      },
    ]);

    await expectPgError(
      () =>
        testDb.db.insert(customers).values({
          name: 'Duplicate National ID',
          phone: '+201000000014',
          address: 'Giza',
          gpsLat: 30.07,
          gpsLng: 31.21,
          nationalId: '29501011234567',
        }),
      '23505',
      'idx_customers_national_id_unique',
    );
  });

  it('rejects non-existent customer_id inserts across tickets, ip_addresses, and router_assignments', async () => {
    await expectPgError(
      () =>
        testDb.db.insert(tickets).values({
          ticketNumber: 'TKT-FK-FAIL',
          customerId: MISSING_CUSTOMER_ID,
          type: 'MAINTENANCE',
          description: 'Invalid customer FK',
          createdByUserId: USER_ID,
        }),
      '23503',
      'tickets_customer_id_customers_id_fk',
    );

    await expectPgError(
      () =>
        testDb.db.insert(ipAddresses).values({
          address: '196.218.50.10',
          status: 'RESERVED',
          customerId: MISSING_CUSTOMER_ID,
        }),
      '23503',
      'ip_addresses_customer_id_customers_id_fk',
    );

    await expectPgError(
      () =>
        testDb.db.insert(routerAssignments).values({
          routerId: ROUTER_ID,
          holderType: 'CUSTOMER',
          customerId: MISSING_CUSTOMER_ID,
          assignedBy: USER_ID,
        }),
      '23503',
      'router_assignments_customer_id_customers_id_fk',
    );
  });

  it('blocks deleting a customer referenced by tickets, ip_addresses, or router_assignments (ON DELETE RESTRICT)', async () => {
    await testDb.db.insert(customers).values({
      id: CUSTOMER_ID,
      name: 'Referenced Customer',
      phone: '+201000000020',
      address: 'Cairo',
      gpsLat: 30.04,
      gpsLng: 31.23,
      status: 'ACTIVE',
    });
    await testDb.db.insert(tickets).values({
      ticketNumber: 'TKT-RESTRICT',
      customerId: CUSTOMER_ID,
      type: 'MAINTENANCE',
      description: 'Blocks delete',
      createdByUserId: USER_ID,
    });
    await testDb.db.insert(ipAddresses).values({
      address: '196.218.50.20',
      status: 'RESERVED',
      customerId: CUSTOMER_ID,
    });
    await testDb.db.insert(routerAssignments).values({
      routerId: ROUTER_ID,
      holderType: 'CUSTOMER',
      customerId: CUSTOMER_ID,
      assignedBy: USER_ID,
    });

    await expectPgError(
      () => testDb.db.delete(customers).where(eq(customers.id, CUSTOMER_ID)),
      '23001',
    );
  });
});
