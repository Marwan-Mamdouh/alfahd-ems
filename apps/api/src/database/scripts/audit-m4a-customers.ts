import 'dotenv/config';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import pkg from 'pg';

const { Pool } = pkg;

export interface M4aAuditQueryable {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

export interface OrphanTicketFinding {
  id: string;
  ticketNumber: string;
  customerId: string;
}

export interface OrphanIpAddressFinding {
  id: string;
  customerId: string;
}

export interface OrphanRouterAssignmentFinding {
  id: string;
  routerId: string;
  customerId: string;
}

export interface ActiveCustomerMissingGpsFinding {
  id: string;
  status: string;
  missingLat: boolean;
  missingLng: boolean;
}

export interface DuplicateNationalIdFinding {
  nationalIdHash: string;
  customerIds: string[];
  count: number;
}

export interface M4aCustomerAuditCounts {
  orphanTickets: number;
  orphanIpAddresses: number;
  orphanRouterAssignments: number;
  activeCustomersMissingGps: number;
  duplicateNationalIdGroups: number;
  totalFindings: number;
}

export interface M4aCustomerAuditReport {
  generatedAt: string;
  nationalIdColumnPresent: boolean;
  passed: boolean;
  counts: M4aCustomerAuditCounts;
  findings: {
    orphanTickets: OrphanTicketFinding[];
    orphanIpAddresses: OrphanIpAddressFinding[];
    orphanRouterAssignments: OrphanRouterAssignmentFinding[];
    activeCustomersMissingGps: ActiveCustomerMissingGpsFinding[];
    duplicateNationalIds: DuplicateNationalIdFinding[];
  };
}

export interface AuditCliOptions {
  format: 'both' | 'json' | 'markdown';
  jsonOut?: string;
  mdOut?: string;
  failOnFindings: boolean;
}

export interface RunAuditCliDeps {
  createPool?: (connectionString: string) => M4aAuditQueryable & { end(): Promise<void> };
  writeOutput?: (text: string) => void;
  writeFile?: (filePath: string, content: string) => void;
}

function hashNationalId(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 12);
}

export async function runM4aCustomerAudit(
  client: M4aAuditQueryable,
  generatedAt: Date = new Date(),
): Promise<M4aCustomerAuditReport> {
  const orphanTicketsResult = await client.query<OrphanTicketFinding>(
    `SELECT t.id, t.ticket_number AS "ticketNumber", t.customer_id AS "customerId"
     FROM tickets t
     LEFT JOIN customers c ON c.id = t.customer_id
     WHERE c.id IS NULL
     ORDER BY t.id`,
  );

  const orphanIpAddressesResult = await client.query<OrphanIpAddressFinding>(
    `SELECT ip.id, ip.customer_id AS "customerId"
     FROM ip_addresses ip
     LEFT JOIN customers c ON c.id = ip.customer_id
     WHERE ip.customer_id IS NOT NULL AND c.id IS NULL
     ORDER BY ip.id`,
  );

  const orphanRouterAssignmentsResult = await client.query<OrphanRouterAssignmentFinding>(
    `SELECT ra.id, ra.router_id AS "routerId", ra.customer_id AS "customerId"
     FROM router_assignments ra
     LEFT JOIN customers c ON c.id = ra.customer_id
     WHERE ra.customer_id IS NOT NULL AND c.id IS NULL
     ORDER BY ra.id`,
  );

  const missingGpsResult = await client.query<ActiveCustomerMissingGpsFinding>(
    `SELECT c.id, c.status, (c.gps_lat IS NULL) AS "missingLat", (c.gps_lng IS NULL) AS "missingLng"
     FROM customers c
     WHERE c.status = 'ACTIVE' AND (c.gps_lat IS NULL OR c.gps_lng IS NULL)
     ORDER BY c.id`,
  );

  const nationalIdColumnResult = await client.query(
    `SELECT 1
     FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'customers'
       AND column_name = 'national_id'
     LIMIT 1`,
  );
  const nationalIdColumnPresent = nationalIdColumnResult.rows.length > 0;

  let duplicateNationalIds: DuplicateNationalIdFinding[] = [];
  if (nationalIdColumnPresent) {
    const duplicateResult = await client.query<{
      nationalId: string;
      customerIds: string[];
      count: number;
    }>(
      `SELECT national_id AS "nationalId",
              array_agg(id ORDER BY id) AS "customerIds",
              COUNT(*)::int AS count
       FROM customers
       WHERE national_id IS NOT NULL
       GROUP BY national_id
       HAVING COUNT(*) > 1
       ORDER BY national_id`,
    );

    duplicateNationalIds = duplicateResult.rows.map((row) => ({
      nationalIdHash: hashNationalId(row.nationalId),
      customerIds: row.customerIds,
      count: row.count,
    }));
  }

  const counts: M4aCustomerAuditCounts = {
    orphanTickets: orphanTicketsResult.rows.length,
    orphanIpAddresses: orphanIpAddressesResult.rows.length,
    orphanRouterAssignments: orphanRouterAssignmentsResult.rows.length,
    activeCustomersMissingGps: missingGpsResult.rows.length,
    duplicateNationalIdGroups: duplicateNationalIds.length,
    totalFindings:
      orphanTicketsResult.rows.length +
      orphanIpAddressesResult.rows.length +
      orphanRouterAssignmentsResult.rows.length +
      missingGpsResult.rows.length +
      duplicateNationalIds.length,
  };

  return {
    generatedAt: generatedAt.toISOString(),
    nationalIdColumnPresent,
    passed: counts.totalFindings === 0,
    counts,
    findings: {
      orphanTickets: orphanTicketsResult.rows,
      orphanIpAddresses: orphanIpAddressesResult.rows,
      orphanRouterAssignments: orphanRouterAssignmentsResult.rows,
      activeCustomersMissingGps: missingGpsResult.rows,
      duplicateNationalIds,
    },
  };
}

export function formatM4aAuditMarkdown(report: M4aCustomerAuditReport): string {
  const statusLabel = report.passed ? 'PASS' : 'FAIL';
  const nationalIdNote = report.nationalIdColumnPresent
    ? `${report.counts.duplicateNationalIdGroups}`
    : `${report.counts.duplicateNationalIdGroups} (column not present)`;

  const lines: string[] = [
    '# M4a Customer Reconciliation Audit Report',
    '',
    `- **Generated At:** ${report.generatedAt}`,
    `- **Gate Status:** ${statusLabel}`,
    `- **Total Findings:** ${report.counts.totalFindings}`,
    '',
    '| Check | Findings |',
    '| :--- | ---: |',
    `| Orphan \`tickets.customer_id\` | ${report.counts.orphanTickets} |`,
    `| Orphan \`ip_addresses.customer_id\` | ${report.counts.orphanIpAddresses} |`,
    `| Orphan \`router_assignments.customer_id\` | ${report.counts.orphanRouterAssignments} |`,
    `| \`ACTIVE\` customers missing GPS | ${report.counts.activeCustomersMissingGps} |`,
    `| Duplicate non-null \`national_id\` groups | ${nationalIdNote} |`,
  ];

  if (report.findings.orphanTickets.length > 0) {
    lines.push('', '## Orphan `tickets.customer_id`', '');
    for (const item of report.findings.orphanTickets) {
      lines.push(
        `- ticket \`${item.id}\` (\`${item.ticketNumber}\`) -> missing customer \`${item.customerId}\` — disposition: pending`,
      );
    }
  }

  if (report.findings.orphanIpAddresses.length > 0) {
    lines.push('', '## Orphan `ip_addresses.customer_id`', '');
    for (const item of report.findings.orphanIpAddresses) {
      lines.push(
        `- ip \`${item.id}\` -> missing customer \`${item.customerId}\` — disposition: pending`,
      );
    }
  }

  if (report.findings.orphanRouterAssignments.length > 0) {
    lines.push('', '## Orphan `router_assignments.customer_id`', '');
    for (const item of report.findings.orphanRouterAssignments) {
      lines.push(
        `- assignment \`${item.id}\` (router \`${item.routerId}\`) -> missing customer \`${item.customerId}\` — disposition: pending`,
      );
    }
  }

  if (report.findings.activeCustomersMissingGps.length > 0) {
    lines.push('', '## `ACTIVE` Customers Missing GPS', '');
    for (const item of report.findings.activeCustomersMissingGps) {
      const missing: string[] = [];
      if (item.missingLat) missing.push('gps_lat');
      if (item.missingLng) missing.push('gps_lng');
      lines.push(`- customer \`${item.id}\` missing ${missing.join(', ')} — disposition: pending`);
    }
  }

  if (report.findings.duplicateNationalIds.length > 0) {
    lines.push('', '## Duplicate Non-Null `national_id` Groups', '');
    for (const item of report.findings.duplicateNationalIds) {
      lines.push(
        `- hash \`${item.nationalIdHash}\` (${item.count} rows): ${item.customerIds.map((id) => `\`${id}\``).join(', ')} — disposition: pending`,
      );
    }
  }

  lines.push('');
  return lines.join('\n');
}

export function parseAuditCliArgs(argv: string[]): AuditCliOptions {
  const options: AuditCliOptions = {
    format: 'both',
    failOnFindings: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--fail-on-findings') {
      options.failOnFindings = true;
    } else if (arg === '--format') {
      const next = argv[i + 1];
      if (next !== 'both' && next !== 'json' && next !== 'markdown') {
        throw new Error(
          `Invalid --format value "${String(next)}". Expected both, json, or markdown.`,
        );
      }
      options.format = next;
      i += 1;
    } else if (arg === '--json-out') {
      const next = argv[i + 1];
      if (!next) {
        throw new Error('Missing file path after --json-out.');
      }
      options.jsonOut = next;
      i += 1;
    } else if (arg === '--md-out') {
      const next = argv[i + 1];
      if (!next) {
        throw new Error('Missing file path after --md-out.');
      }
      options.mdOut = next;
      i += 1;
    }
  }

  return options;
}

export async function runAuditCli(
  env: NodeJS.ProcessEnv = process.env,
  argv: string[] = process.argv.slice(2),
  deps: RunAuditCliDeps = {},
): Promise<number> {
  const options = parseAuditCliArgs(argv);
  const connectionString = env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is required to run the M4a audit script.');
  }

  const createPool =
    deps.createPool ?? ((url: string) => new Pool({ connectionString: url, max: 1 }));
  const writeOutput = deps.writeOutput ?? ((text: string) => process.stdout.write(text));
  const writeFile =
    deps.writeFile ??
    ((filePath: string, content: string) => {
      fs.mkdirSync(path.dirname(path.resolve(filePath)), { recursive: true });
      fs.writeFileSync(filePath, content, 'utf8');
    });

  const pool = createPool(connectionString);
  try {
    const report = await runM4aCustomerAudit(pool);
    const jsonOutput = `${JSON.stringify(report, null, 2)}\n`;
    const mdOutput = formatM4aAuditMarkdown(report);

    if (options.jsonOut) {
      writeFile(options.jsonOut, jsonOutput);
    }
    if (options.mdOut) {
      writeFile(options.mdOut, mdOutput);
    }

    if (options.format === 'json') {
      writeOutput(jsonOutput);
    } else if (options.format === 'markdown') {
      writeOutput(mdOutput);
    } else {
      writeOutput(`${jsonOutput}\n${mdOutput}`);
    }

    if (options.failOnFindings && !report.passed) {
      return 2;
    }
    return 0;
  } finally {
    await pool.end();
  }
}

const isDirectExecution =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  runAuditCli()
    .then((exitCode) => {
      process.exitCode = exitCode;
    })
    .catch((error: unknown) => {
      process.stderr.write(
        `M4a customer audit failed: ${error instanceof Error ? error.message : String(error)}\n`,
      );
      process.exitCode = 1;
    });
}
