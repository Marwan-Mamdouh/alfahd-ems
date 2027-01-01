import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { afterEach, describe, expect, it } from 'vitest';
import {
  formatM4aAuditMarkdown,
  parseAuditCliArgs,
  runAuditCli,
  runM4aCustomerAudit,
} from './audit-m4a-customers.js';

const DRIZZLE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../drizzle');

const PRE_M4A_MIGRATION_TAGS = [
  '0000_baseline',
  '0001_giant_the_executioner',
  '0002_melodic_northstar',
  '0003_aberrant_doctor_spectrum',
  '0004_bored_krista_starr',
  '0005_m2b_supply_routers_ip',
  '0006_wise_ozymandias',
  '0007_same_tattoo',
  '0008_spooky_hardball',
  '0009_mighty_domino',
  '0010_m3a_ticket_core',
  '0011_m3b_morning_batch_dispatch',
  '0012_m3c_tracking_notifications',
];

async function createPreM4aPgliteDb(): Promise<PGlite> {
  const client = await PGlite.create();
  for (const tag of PRE_M4A_MIGRATION_TAGS) {
    const sqlPath = path.join(DRIZZLE_DIR, `${tag}.sql`);
    const sqlContent = fs.readFileSync(sqlPath, 'utf8');
    const statements = sqlContent
      .split('--> statement-breakpoint')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    for (const stmt of statements) {
      await client.exec(stmt);
    }
  }
  return client;
}

describe('audit-m4a-customers (pre-M4a PGLite)', () => {
  const clients: PGlite[] = [];

  async function openDb(): Promise<PGlite> {
    const client = await createPreM4aPgliteDb();
    clients.push(client);
    return client;
  }

  afterEach(async () => {
    while (clients.length > 0) {
      const client = clients.pop();
      await client?.close();
    }
  });

  it('detects orphan FKs and null-GPS ACTIVE customers without mutating rows, then passes after remediation', async () => {
    const db = await openDb();
    const userId = '10000000-0000-4000-8000-000000000001';
    const productId = '20000000-0000-4000-8000-000000000001';
    const routerId = '30000000-0000-4000-8000-000000000001';
    const validCustomerId = '40000000-0000-4000-8000-000000000001';
    const missingGpsCustomerId = '40000000-0000-4000-8000-000000000002';
    const inactiveNoGpsCustomerId = '40000000-0000-4000-8000-000000000003';
    const orphanCustomerId = '49999999-0000-4000-8000-000000000099';
    const orphanTicketId = '50000000-0000-4000-8000-000000000001';
    const validTicketId = '50000000-0000-4000-8000-000000000002';
    const orphanIpId = '60000000-0000-4000-8000-000000000001';
    const validIpId = '60000000-0000-4000-8000-000000000002';
    const orphanAssignmentId = '70000000-0000-4000-8000-000000000001';

    await db.query(
      `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, 'Admin', 'admin@test.local', 'hash', 'ADMIN')`,
      [userId],
    );
    await db.query(
      `INSERT INTO products (id, name, sku, model, category, is_serialized) VALUES ($1, 'Router', 'SKU-1', 'M1', 'Routers', true)`,
      [productId],
    );
    await db.query(
      `INSERT INTO routers (id, serial_number, product_id) VALUES ($1, 'SN-001', $2)`,
      [routerId, productId],
    );
    await db.query(
      `INSERT INTO customers (id, name, phone, address, gps_lat, gps_lng, status) VALUES
        ($1, 'Valid Active', '+201000000001', 'Cairo', 30.0444, 31.2357, 'ACTIVE'),
        ($2, 'Missing GPS Active', '+201000000002', 'Giza', NULL, 31.2001, 'ACTIVE'),
        ($3, 'Inactive No GPS', '+201000000003', 'Alex', NULL, NULL, 'INACTIVE')`,
      [validCustomerId, missingGpsCustomerId, inactiveNoGpsCustomerId],
    );
    await db.query(
      `INSERT INTO tickets (id, ticket_number, customer_id, type, description, created_by_user_id) VALUES
        ($1, 'TKT-ORPHAN', $2, 'MAINTENANCE', 'Orphan ticket', $3),
        ($4, 'TKT-VALID', $5, 'MAINTENANCE', 'Valid ticket', $3)`,
      [orphanTicketId, orphanCustomerId, userId, validTicketId, validCustomerId],
    );
    await db.query(
      `INSERT INTO ip_addresses (id, address, status, customer_id) VALUES
        ($1, '196.218.42.10', 'RESERVED', $2),
        ($3, '196.218.42.11', 'FREE', NULL)`,
      [orphanIpId, orphanCustomerId, validIpId],
    );
    await db.query(
      `INSERT INTO router_assignments (id, router_id, holder_type, customer_id, assigned_by) VALUES
        ($1, $2, 'CUSTOMER', $3, $4)`,
      [orphanAssignmentId, routerId, orphanCustomerId, userId],
    );

    const fixedDate = new Date('2027-01-01T12:00:00.000Z');
    const report = await runM4aCustomerAudit(db, fixedDate);

    expect(report.generatedAt).toBe('2027-01-01T12:00:00.000Z');
    expect(report.nationalIdColumnPresent).toBe(false);
    expect(report.passed).toBe(false);
    expect(report.counts).toEqual({
      orphanTickets: 1,
      orphanIpAddresses: 1,
      orphanRouterAssignments: 1,
      activeCustomersMissingGps: 1,
      duplicateNationalIdGroups: 0,
      totalFindings: 4,
    });
    expect(report.findings.orphanTickets).toEqual([
      { id: orphanTicketId, ticketNumber: 'TKT-ORPHAN', customerId: orphanCustomerId },
    ]);
    expect(report.findings.orphanIpAddresses).toEqual([
      { id: orphanIpId, customerId: orphanCustomerId },
    ]);
    expect(report.findings.orphanRouterAssignments).toEqual([
      { id: orphanAssignmentId, routerId, customerId: orphanCustomerId },
    ]);
    expect(report.findings.activeCustomersMissingGps).toEqual([
      { id: missingGpsCustomerId, status: 'ACTIVE', missingLat: true, missingLng: false },
    ]);
    expect(report.findings.duplicateNationalIds).toEqual([]);

    const serializedJson = JSON.stringify(report);
    expect(serializedJson).not.toContain('196.218.42.10');

    const markdown = formatM4aAuditMarkdown(report);
    expect(markdown).toContain('FAIL');
    expect(markdown).toContain(orphanTicketId);
    expect(markdown).toContain(orphanIpId);
    expect(markdown).toContain(orphanAssignmentId);
    expect(markdown).toContain(missingGpsCustomerId);
    expect(markdown).toContain('disposition: pending');
    expect(markdown).not.toContain('196.218.42.10');
    expect(markdown).toContain('not present');

    // Confirm read-only: row counts unchanged
    const ticketCount = await db.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM tickets',
    );
    expect(ticketCount.rows[0].count).toBe('2');

    // Remediate findings and verify audit passes
    await db.query(
      `INSERT INTO customers (id, name, phone, address, gps_lat, gps_lng, status)
       VALUES ($1, 'Backfilled Customer', '+201000000099', 'Cairo', 30.05, 31.25, 'ACTIVE')`,
      [orphanCustomerId],
    );
    await db.query(`UPDATE customers SET gps_lat = 30.06 WHERE id = $1`, [missingGpsCustomerId]);

    const afterReport = await runM4aCustomerAudit(db, fixedDate);
    expect(afterReport.passed).toBe(true);
    expect(afterReport.counts.totalFindings).toBe(0);
    expect(formatM4aAuditMarkdown(afterReport)).toContain('PASS');
  });

  it('detects duplicate non-null national_id values, ignores NULLs, and redacts raw national_id', async () => {
    const db = await openDb();
    await db.exec('ALTER TABLE customers ADD COLUMN national_id varchar(30)');

    const rawDuplicate = '29001011234567';
    const c1 = '41000000-0000-4000-8000-000000000001';
    const c2 = '41000000-0000-4000-8000-000000000002';
    const c3 = '41000000-0000-4000-8000-000000000003';
    const c4 = '41000000-0000-4000-8000-000000000004';

    await db.query(
      `INSERT INTO customers (id, name, phone, address, gps_lat, gps_lng, status, national_id) VALUES
        ($1, 'Dup 1', '+201001110001', 'Cairo', 30.04, 31.23, 'ACTIVE', $5),
        ($2, 'Dup 2', '+201001110002', 'Cairo', 30.05, 31.24, 'ACTIVE', $5),
        ($3, 'Null 1', '+201001110003', 'Giza', 30.06, 31.21, 'ACTIVE', NULL),
        ($4, 'Null 2', '+201001110004', 'Giza', 30.07, 31.22, 'ACTIVE', NULL)`,
      [c1, c2, c3, c4, rawDuplicate],
    );

    const report = await runM4aCustomerAudit(db, new Date('2027-01-01T12:00:00.000Z'));

    expect(report.nationalIdColumnPresent).toBe(true);
    expect(report.passed).toBe(false);
    expect(report.counts.duplicateNationalIdGroups).toBe(1);
    expect(report.counts.totalFindings).toBe(1);
    expect(report.findings.duplicateNationalIds).toHaveLength(1);
    expect(report.findings.duplicateNationalIds[0].customerIds).toEqual([c1, c2]);
    expect(report.findings.duplicateNationalIds[0].count).toBe(2);
    expect(report.findings.duplicateNationalIds[0].nationalIdHash).toMatch(/^[0-9a-f]{12}$/);

    const serializedJson = JSON.stringify(report);
    const markdown = formatM4aAuditMarkdown(report);
    expect(serializedJson).not.toContain(rawDuplicate);
    expect(markdown).not.toContain(rawDuplicate);
    expect(markdown).toContain(report.findings.duplicateNationalIds[0].nationalIdHash);
  });
});

describe('audit-m4a-customers CLI', () => {
  it('parses CLI flags and validates missing/invalid arguments', () => {
    expect(parseAuditCliArgs([])).toEqual({ format: 'both', failOnFindings: false });
    expect(
      parseAuditCliArgs([
        '--format',
        'json',
        '--json-out',
        'out/audit.json',
        '--md-out',
        'out/audit.md',
        '--fail-on-findings',
      ]),
    ).toEqual({
      format: 'json',
      jsonOut: 'out/audit.json',
      mdOut: 'out/audit.md',
      failOnFindings: true,
    });
    expect(() => parseAuditCliArgs(['--format', 'xml'])).toThrow(/Invalid --format/);
    expect(() => parseAuditCliArgs(['--json-out'])).toThrow(/Missing file path/);
    expect(() => parseAuditCliArgs(['--md-out'])).toThrow(/Missing file path/);
  });

  it('prefers MIGRATION_DATABASE_URL, fails cleanly when unset, and handles NODE_ENV=production without dotenv', async () => {
    await expect(runAuditCli({}, [])).rejects.toThrow(/MIGRATION_DATABASE_URL or DATABASE_URL/);

    const seenUrls: string[] = [];
    const writtenOutput: string[] = [];
    const writtenFiles = new Map<string, string>();
    const db = await createPreM4aPgliteDb();

    try {
      const exitCode = await runAuditCli(
        {
          NODE_ENV: 'production',
          DATABASE_URL: 'postgres://ignored@localhost/app',
          MIGRATION_DATABASE_URL: 'postgres://preferred@localhost/migrate',
        },
        ['--format', 'markdown', '--json-out', 'tmp/r.json', '--md-out', 'tmp/r.md'],
        {
          createPool: (url) => {
            seenUrls.push(url);
            return {
              query: (sql, params) => db.query(sql, params),
              end: async () => undefined,
            };
          },
          writeOutput: (text) => writtenOutput.push(text),
          writeFile: (filePath, content) => {
            writtenFiles.set(filePath, content);
          },
        },
      );

      expect(exitCode).toBe(0);
      expect(seenUrls).toEqual(['postgres://preferred@localhost/migrate']);
      expect(writtenOutput.join('')).toContain('Gate Status:** PASS');
      expect(JSON.parse(writtenFiles.get('tmp/r.json') ?? '{}').passed).toBe(true);
      expect(writtenFiles.get('tmp/r.md')).toContain('# M4a Customer Reconciliation Audit Report');

      // Returns exit code 2 with --fail-on-findings when an anomaly is present
      await db.query(
        `INSERT INTO customers (name, phone, address, status) VALUES ('No GPS', '+201000000077', 'Cairo', 'ACTIVE')`,
      );
      const failCode = await runAuditCli(
        {
          NODE_ENV: 'production',
          DATABASE_URL: 'postgres://app@localhost/app',
        },
        ['--format', 'json', '--fail-on-findings'],
        {
          createPool: () => ({
            query: (sql, params) => db.query(sql, params),
            end: async () => undefined,
          }),
          writeOutput: () => undefined,
        },
      );
      expect(failCode).toBe(2);
    } finally {
      await db.close();
    }
  });
});
