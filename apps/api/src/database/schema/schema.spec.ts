import { describe, expect, it } from 'vitest';
import { getTableConfig } from 'drizzle-orm/pg-core';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  assignmentBatches,
  assignmentSuggestions,
  customers,
  deviceTokens,
  ipAddresses,
  ipHistory,
  routerAssignments,
  routerStatusHistory,
  systemSettingHistory,
  systemSettings,
  technicianLocations,
  ticketPhotos,
  ticketRoutes,
  ticketStatusHistory,
  tickets,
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

describe('Phase 3 schema and linear migrations (M3a -> M3b -> M3c)', () => {
  const drizzleDir = path.resolve(__dirname, '../../../drizzle');

  it('orders Phase 3 migrations linearly after 0009_mighty_domino in _journal.json', () => {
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
    ]);
  });

  it('defines M3a customer stub without M4 CRM fields and zero deferred FKs to customers', () => {
    const customerConfig = getTableConfig(customers);
    const customerCols = customerConfig.columns.map((c) => c.name);
    expect(customerCols).toEqual([
      'id',
      'name',
      'phone',
      'address',
      'gps_lat',
      'gps_lng',
      'status',
      'created_at',
      'updated_at',
    ]);
    expect(customerCols).not.toContain('national_id');
    expect(customerCols).not.toContain('subscription_plan');
    expect(customerCols).not.toContain('billing_account_id');
    expect(customerCols).not.toContain('contract_start');

    const ticketConfig = getTableConfig(tickets);
    expect(ticketConfig.columns.map((c) => c.name)).toContain('customer_id');
    expect(ticketConfig.foreignKeys.some((fk) => fk.reference().foreignTable === customers)).toBe(
      false,
    );

    const routerAssignmentConfig = getTableConfig(routerAssignments);
    const raCustomerCol = routerAssignmentConfig.columns.find((c) => c.name === 'customer_id');
    expect(raCustomerCol).toBeDefined();
    expect(raCustomerCol?.notNull).toBe(false);
    expect(
      routerAssignmentConfig.foreignKeys.some((fk) => fk.reference().foreignTable === customers),
    ).toBe(false);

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
