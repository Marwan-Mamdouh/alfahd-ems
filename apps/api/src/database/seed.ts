import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { eq, inArray } from 'drizzle-orm';
import pkg from 'pg';
import * as argon2 from 'argon2';
import type {
  AssignmentSuggestionScoreDetailsDto,
  TechnicianBatchSnapshotDto,
} from '@alfahd/types';
import {
  assignmentBatches,
  assignmentSuggestions,
  attendanceRecords,
  customers,
  deviceTokens,
  employeeStatusHistory,
  ipAddresses,
  ipHistory,
  products,
  routerAssignments,
  routerConditionHistory,
  routers,
  routerStatusHistory,
  stockMovements,
  systemSettingHistory,
  systemSettings,
  technicianLocations,
  ticketPhotos,
  ticketRoutes,
  tickets,
  ticketStatusHistory,
  users,
  warehouseInventory,
  warehouses,
  // @ts-expect-error Node native type stripping requires explicit .ts extension on disk
} from './schema/index.ts';

const { Pool } = pkg;

const CAIRO_TZ = 'Africa/Cairo';
const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;

function seedUuid(groupHex: string, seq: number): string {
  const padded = seq.toString(16).padStart(12, '0');
  return `${groupHex.padStart(8, '0')}-0000-4000-8000-${padded}`;
}

const cairoDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: CAIRO_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function toCairoDateString(date: Date): string {
  return cairoDateFormatter.format(date);
}

function getCairoOffsetMs(date: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: CAIRO_TZ,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);

  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = Number.parseInt(part.value, 10);
    }
  }
  const hour = map.hour === 24 ? 0 : map.hour;
  const asUtc = Date.UTC(map.year, map.month - 1, map.day, hour, map.minute, map.second);
  return asUtc - date.getTime();
}

function cairoLocalToUtc(workDate: string, hour: number, minute: number): Date {
  const [y, m, d] = workDate.split('-').map((n) => Number.parseInt(n, 10));
  const approxUtc = new Date(Date.UTC(y, m - 1, d, hour, minute, 0));
  const offsetMs = getCairoOffsetMs(approxUtc);
  return new Date(approxUtc.getTime() - offsetMs);
}

function dateDaysAgo(now: Date, daysAgo: number): string {
  return toCairoDateString(new Date(now.getTime() - daysAgo * DAY_MS));
}

function compactDate(workDate: string): string {
  return workDate.replaceAll('-', '');
}

async function seed() {
  console.log('Starting comprehensive client-demo database seed...');

  const pool = new Pool({
    connectionString:
      process.env.DATABASE_URL ||
      'postgresql://alfahd:alfahd_dev_password@localhost:5432/alfahd_ems',
  });

  const db = drizzle(pool);
  const now = new Date();
  const today = toCairoDateString(now);
  const d1 = dateDaysAgo(now, 1);
  const d2 = dateDaysAgo(now, 2);
  const d3 = dateDaysAgo(now, 3);
  const d4 = dateDaysAgo(now, 4);
  const ticketDatePrefix = compactDate(today);
  const d1Prefix = compactDate(d1);

  try {
    const passwordHash = await argon2.hash('password123');

    // ─── 1. Warehouses (3) ────────────────────────────────────────────────────
    const warehouseIds = {
      cairo: seedUuid('10000001', 1),
      giza: seedUuid('10000001', 2),
      alex: seedUuid('10000001', 3),
    };

    const warehouseSeed = [
      {
        id: warehouseIds.cairo,
        name: 'Cairo Main Warehouse',
        address: '14 Abbas El-Akkad St, Nasr City, Cairo',
        gpsLat: 30.0561,
        gpsLng: 31.3301,
        geofenceRadiusMeters: 150,
        managerId: null,
        isActive: true,
      },
      {
        id: warehouseIds.giza,
        name: 'Giza Branch Warehouse',
        address: '28 Gameat El-Dewal El-Arabeya St, Mohandessin, Giza',
        gpsLat: 30.0609,
        gpsLng: 31.2001,
        geofenceRadiusMeters: 200,
        managerId: null,
        isActive: true,
      },
      {
        id: warehouseIds.alex,
        name: 'Alexandria Regional Warehouse',
        address: '52 Fawzy Moaz St, Smouha, Alexandria',
        gpsLat: 31.2156,
        gpsLng: 29.9461,
        geofenceRadiusMeters: 150,
        managerId: null,
        isActive: true,
      },
    ];

    for (const wh of warehouseSeed) {
      await db
        .insert(warehouses)
        .values(wh)
        .onConflictDoUpdate({
          target: warehouses.id,
          set: {
            name: wh.name,
            address: wh.address,
            gpsLat: wh.gpsLat,
            gpsLng: wh.gpsLng,
            geofenceRadiusMeters: wh.geofenceRadiusMeters,
            isActive: wh.isActive,
            updatedAt: now,
          },
        });
    }

    // ─── 2. Users / Employees (14) ────────────────────────────────────────────
    const userDefinitions = [
      {
        name: 'Ahmed El-Mansoury',
        email: 'admin@alfahd.local',
        role: 'ADMIN' as const,
        department: 'MANAGEMENT' as const,
        phone: '+201001112201',
        nationalId: '28801011200111',
        hireDate: '2021-03-15',
        assignedWarehouseId: warehouseIds.cairo,
        status: 'ACTIVE' as const,
        isActive: true,
      },
      {
        name: 'Khaled Abdelrahman',
        email: 'warehouse@alfahd.local',
        role: 'WAREHOUSE_STAFF' as const,
        department: 'WAREHOUSE' as const,
        phone: '+201001112202',
        nationalId: '29004121200222',
        hireDate: '2022-01-10',
        assignedWarehouseId: warehouseIds.cairo,
        status: 'ACTIVE' as const,
        isActive: true,
      },
      {
        name: 'Nourhan El-Sayed',
        email: 'cs@alfahd.local',
        role: 'CS' as const,
        department: 'CUSTOMER_SERVICE' as const,
        phone: '+201001112203',
        nationalId: '29506201200333',
        hireDate: '2022-06-01',
        assignedWarehouseId: warehouseIds.cairo,
        status: 'ACTIVE' as const,
        isActive: true,
      },
      {
        name: 'Mahmoud Hassan',
        email: 'tech@alfahd.local',
        role: 'TECHNICIAN' as const,
        department: 'TECHNICAL' as const,
        phone: '+201001112204',
        nationalId: '29308151200444',
        hireDate: '2022-09-01',
        assignedWarehouseId: warehouseIds.cairo,
        status: 'ACTIVE' as const,
        isActive: true,
      },
      {
        name: 'Tarek Soliman',
        email: 'tarek.soliman@alfahd.local',
        role: 'WAREHOUSE_STAFF' as const,
        department: 'WAREHOUSE' as const,
        phone: '+201001112205',
        nationalId: '29102111200555',
        hireDate: '2023-02-14',
        assignedWarehouseId: warehouseIds.giza,
        status: 'ACTIVE' as const,
        isActive: true,
      },
      {
        name: 'Salma Mostafa',
        email: 'salma.mostafa@alfahd.local',
        role: 'CS' as const,
        department: 'CUSTOMER_SERVICE' as const,
        phone: '+201001112206',
        nationalId: '29703191200666',
        hireDate: '2023-05-01',
        assignedWarehouseId: warehouseIds.giza,
        status: 'ACTIVE' as const,
        isActive: true,
      },
      {
        name: 'Omar Farouk',
        email: 'omar.farouk@alfahd.local',
        role: 'TECHNICIAN' as const,
        department: 'TECHNICAL' as const,
        phone: '+201001112207',
        nationalId: '29405221200777',
        hireDate: '2023-01-20',
        assignedWarehouseId: warehouseIds.cairo,
        status: 'ACTIVE' as const,
        isActive: true,
      },
      {
        name: 'Youssef Ibrahim',
        email: 'youssef.ibrahim@alfahd.local',
        role: 'TECHNICIAN' as const,
        department: 'TECHNICAL' as const,
        phone: '+201001112208',
        nationalId: '29607101200888',
        hireDate: '2023-04-03',
        assignedWarehouseId: warehouseIds.giza,
        status: 'ACTIVE' as const,
        isActive: true,
      },
      {
        name: 'Karim Nabil',
        email: 'karim.nabil@alfahd.local',
        role: 'TECHNICIAN' as const,
        department: 'TECHNICAL' as const,
        phone: '+201001112209',
        nationalId: '29211251200999',
        hireDate: '2023-07-15',
        assignedWarehouseId: warehouseIds.giza,
        status: 'ACTIVE' as const,
        isActive: true,
      },
      {
        name: 'Mostafa Adel',
        email: 'mostafa.adel@alfahd.local',
        role: 'TECHNICIAN' as const,
        department: 'TECHNICAL' as const,
        phone: '+201001112210',
        nationalId: '29509081201010',
        hireDate: '2024-01-08',
        assignedWarehouseId: warehouseIds.cairo,
        status: 'ACTIVE' as const,
        isActive: true,
      },
      {
        name: 'Hossam El-Din',
        email: 'hossam.eldin@alfahd.local',
        role: 'TECHNICIAN' as const,
        department: 'TECHNICAL' as const,
        phone: '+201001112211',
        nationalId: '29412140201111',
        hireDate: '2024-03-01',
        assignedWarehouseId: warehouseIds.alex,
        status: 'ACTIVE' as const,
        isActive: true,
      },
      {
        name: 'Sherif Gamal',
        email: 'sherif.gamal@alfahd.local',
        role: 'TECHNICIAN' as const,
        department: 'TECHNICAL' as const,
        phone: '+201001112212',
        nationalId: '29304020201212',
        hireDate: '2024-06-15',
        assignedWarehouseId: warehouseIds.alex,
        status: 'ACTIVE' as const,
        isActive: true,
      },
      {
        name: 'Walid Samir',
        email: 'walid.samir@alfahd.local',
        role: 'TECHNICIAN' as const,
        department: 'TECHNICAL' as const,
        phone: '+201001112213',
        nationalId: '29108281201313',
        hireDate: '2022-11-01',
        assignedWarehouseId: warehouseIds.cairo,
        status: 'ON_LEAVE' as const,
        isActive: true,
      },
      {
        name: 'Bassem Fathy',
        email: 'bassem.fathy@alfahd.local',
        role: 'TECHNICIAN' as const,
        department: 'TECHNICAL' as const,
        phone: '+201001112214',
        nationalId: '28910101201414',
        hireDate: '2021-08-20',
        assignedWarehouseId: warehouseIds.giza,
        status: 'INACTIVE' as const,
        isActive: false,
      },
    ];

    for (const u of userDefinitions) {
      await db
        .insert(users)
        .values({
          ...u,
          passwordHash,
        })
        .onConflictDoUpdate({
          target: users.email,
          set: {
            name: u.name,
            passwordHash,
            role: u.role,
            department: u.department,
            phone: u.phone,
            nationalId: u.nationalId,
            hireDate: u.hireDate,
            assignedWarehouseId: u.assignedWarehouseId,
            status: u.status,
            isActive: u.isActive,
            updatedAt: now,
          },
        });
    }

    const seededUserRows = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(
        inArray(
          users.email,
          userDefinitions.map((u) => u.email),
        ),
      );

    const userIdByEmail = new Map<string, string>(seededUserRows.map((u) => [u.email, u.id]));
    const uid = (email: string): string => {
      const id = userIdByEmail.get(email);
      if (!id) throw new Error(`Missing seeded user ID for ${email}`);
      return id;
    };

    const adminId = uid('admin@alfahd.local');
    const whCairoId = uid('warehouse@alfahd.local');
    const whGizaId = uid('tarek.soliman@alfahd.local');
    const csId = uid('cs@alfahd.local');
    const csGizaId = uid('salma.mostafa@alfahd.local');
    const techMahmoudId = uid('tech@alfahd.local');
    const techOmarId = uid('omar.farouk@alfahd.local');
    const techYoussefId = uid('youssef.ibrahim@alfahd.local');
    const techKarimId = uid('karim.nabil@alfahd.local');
    const techMostafaId = uid('mostafa.adel@alfahd.local');
    const techHossamId = uid('hossam.eldin@alfahd.local');
    const techSherifId = uid('sherif.gamal@alfahd.local');
    const techWalidId = uid('walid.samir@alfahd.local');
    const techBassemId = uid('bassem.fathy@alfahd.local');

    // Backfill warehouse managers now that user IDs are resolved
    await db
      .update(warehouses)
      .set({ managerId: whCairoId })
      .where(eq(warehouses.id, warehouseIds.cairo));
    await db
      .update(warehouses)
      .set({ managerId: whGizaId })
      .where(eq(warehouses.id, warehouseIds.giza));
    await db
      .update(warehouses)
      .set({ managerId: adminId })
      .where(eq(warehouses.id, warehouseIds.alex));

    // ─── 3. Employee Status History (3) ───────────────────────────────────────
    await db
      .insert(employeeStatusHistory)
      .values([
        {
          id: seedUuid('10000002', 1),
          employeeId: techWalidId,
          actorId: adminId,
          previousStatus: 'ACTIVE',
          status: 'ON_LEAVE',
          reason: 'Approved annual leave for one week',
          createdAt: new Date(now.getTime() - 2 * DAY_MS),
        },
        {
          id: seedUuid('10000002', 2),
          employeeId: techBassemId,
          actorId: adminId,
          previousStatus: 'ACTIVE',
          status: 'INACTIVE',
          reason: 'Resigned at end of previous quarter',
          createdAt: new Date(now.getTime() - 25 * DAY_MS),
        },
        {
          id: seedUuid('10000002', 3),
          employeeId: techOmarId,
          actorId: adminId,
          previousStatus: 'ON_LEAVE',
          status: 'ACTIVE',
          reason: 'Returned from medical leave and cleared for field duty',
          createdAt: new Date(now.getTime() - 10 * DAY_MS),
        },
      ])
      .onConflictDoNothing();

    // ─── 4. Attendance Records (today open + past 4 days closed) ──────────────
    const activeAttendees = [
      {
        userId: adminId,
        lat: 30.0562,
        lng: 31.3302,
        dist: 15,
        hour: 8,
        min: 50,
        status: 'ON_TIME' as const,
      },
      {
        userId: whCairoId,
        lat: 30.056,
        lng: 31.3303,
        dist: 22,
        hour: 8,
        min: 48,
        status: 'ON_TIME' as const,
      },
      {
        userId: csId,
        lat: 30.0563,
        lng: 31.3299,
        dist: 29,
        hour: 8,
        min: 56,
        status: 'ON_TIME' as const,
      },
      {
        userId: whGizaId,
        lat: 30.0611,
        lng: 31.2003,
        dist: 28,
        hour: 8,
        min: 45,
        status: 'ON_TIME' as const,
      },
      {
        userId: csGizaId,
        lat: 30.0608,
        lng: 31.2005,
        dist: 41,
        hour: 9,
        min: 12,
        status: 'LATE' as const,
      },
      {
        userId: techMahmoudId,
        lat: 30.0564,
        lng: 31.3304,
        dist: 44,
        hour: 8,
        min: 52,
        status: 'ON_TIME' as const,
      },
      {
        userId: techOmarId,
        lat: 30.0559,
        lng: 31.3296,
        dist: 53,
        hour: 9,
        min: 14,
        status: 'LATE' as const,
      },
      {
        userId: techYoussefId,
        lat: 30.0612,
        lng: 31.1998,
        dist: 46,
        hour: 8,
        min: 54,
        status: 'ON_TIME' as const,
      },
      {
        userId: techKarimId,
        lat: 30.0605,
        lng: 31.2006,
        dist: 65,
        hour: 8,
        min: 58,
        status: 'ON_TIME' as const,
      },
      {
        userId: techMostafaId,
        lat: 30.0565,
        lng: 31.3306,
        dist: 62,
        hour: 9,
        min: 18,
        status: 'LATE' as const,
      },
      {
        userId: techHossamId,
        lat: 31.2158,
        lng: 29.9462,
        dist: 24,
        hour: 8,
        min: 47,
        status: 'ON_TIME' as const,
      },
      {
        userId: techSherifId,
        lat: 31.2152,
        lng: 29.9467,
        dist: 72,
        hour: 8,
        min: 59,
        status: 'ON_TIME' as const,
      },
    ];

    const attendanceRows = [];
    // Today: open check-ins (checkOutAt: null) so all active technicians show as checked in on Live Map
    for (const a of activeAttendees) {
      attendanceRows.push({
        userId: a.userId,
        workDate: today,
        checkInAt: cairoLocalToUtc(today, a.hour, a.min),
        checkInLat: a.lat,
        checkInLng: a.lng,
        checkInDistanceM: a.dist,
        checkOutAt: null,
        status: a.status,
        overrideReason: null,
        overriddenBy: null,
        overriddenAt: null,
      });
    }

    // Past 4 days: closed shifts for realistic history & reports
    const pastDates = [d1, d2, d3, d4];
    for (let dayIdx = 0; dayIdx < pastDates.length; dayIdx++) {
      const workDate = pastDates[dayIdx];
      for (let i = 0; i < activeAttendees.length; i++) {
        const a = activeAttendees[i];
        const isLate = (i + dayIdx) % 5 === 0;
        const isOverride1 = dayIdx === 0 && a.userId === techOmarId;
        const isOverride2 = dayIdx === 2 && a.userId === techMostafaId;
        const checkInHour = isLate ? 9 : 8;
        const checkInMin = isLate ? 10 + (i % 15) : 42 + (i % 16);
        attendanceRows.push({
          userId: a.userId,
          workDate,
          checkInAt: cairoLocalToUtc(workDate, checkInHour, checkInMin),
          checkInLat: a.lat,
          checkInLng: a.lng,
          checkInDistanceM: a.dist + dayIdx * 3,
          checkOutAt: cairoLocalToUtc(workDate, 17, 5 + (i % 40)),
          status: (isOverride1 || isOverride2 ? 'ON_TIME' : isLate ? 'LATE' : 'ON_TIME') as
            'ON_TIME' | 'LATE',
          overrideReason: isOverride1
            ? 'Field dispatch started directly from customer site'
            : isOverride2
              ? 'GPS drift near basement entrance verified by supervisor'
              : null,
          overriddenBy: isOverride1 || isOverride2 ? adminId : null,
          overriddenAt: isOverride1 || isOverride2 ? cairoLocalToUtc(workDate, 12, 30) : null,
        });
      }
    }

    for (const row of attendanceRows) {
      await db
        .insert(attendanceRecords)
        .values(row)
        .onConflictDoUpdate({
          target: [attendanceRecords.userId, attendanceRecords.workDate],
          set: {
            checkInAt: row.checkInAt,
            checkInLat: row.checkInLat,
            checkInLng: row.checkInLng,
            checkInDistanceM: row.checkInDistanceM,
            checkOutAt: row.checkOutAt,
            status: row.status,
            overrideReason: row.overrideReason,
            overriddenBy: row.overriddenBy,
            overriddenAt: row.overriddenAt,
            updatedAt: now,
          },
        });
    }

    // ─── 5. Products (8) ──────────────────────────────────────────────────────
    const productSeed = [
      {
        id: seedUuid('20000001', 1),
        name: 'Huawei EchoLife HG8245H5',
        sku: 'SKU-RTR-HG8245',
        model: 'HG8245H5',
        category: 'Routers',
        description: 'Dual-band GPON ONT optical terminal with 4 GE ports and Wi-Fi.',
        lowStockThreshold: 5,
        isSerialized: true,
        isActive: true,
      },
      {
        id: seedUuid('20000001', 2),
        name: 'TP-Link Archer AX55',
        sku: 'SKU-RTR-AX55',
        model: 'AX3000',
        category: 'Routers',
        description: 'Wi-Fi 6 dual-band gigabit router for high-speed residential packages.',
        lowStockThreshold: 5,
        isSerialized: true,
        isActive: true,
      },
      {
        id: seedUuid('20000001', 3),
        name: 'MikroTik hAP ac3',
        sku: 'SKU-RTR-HAPAC3',
        model: 'RBD53iG-5HacD2HnD',
        category: 'Routers',
        description: 'Enterprise-grade dual-band router with external high-gain antennas.',
        lowStockThreshold: 4,
        isSerialized: true,
        isActive: true,
      },
      {
        id: seedUuid('20000001', 4),
        name: 'ZTE ZXHN F670L',
        sku: 'SKU-RTR-F670L',
        model: 'F670L',
        category: 'Routers',
        description: 'Dual-band AC1200 GPON fiber gateway for FTTH subscribers.',
        lowStockThreshold: 5,
        isSerialized: true,
        isActive: true,
      },
      {
        id: seedUuid('20000001', 5),
        name: 'Cat6 UTP Patch Cable (100m Box)',
        sku: 'SKU-CBL-CAT6-100',
        model: 'CAT6-100M',
        category: 'Cables',
        description: 'Pure copper shielded Cat6 pull box for indoor/outdoor drops.',
        lowStockThreshold: 15,
        isSerialized: false,
        isActive: true,
      },
      {
        id: seedUuid('20000001', 6),
        name: 'Fiber Optic Patch Cord SC/APC 3m',
        sku: 'SKU-FBR-SCAPC-3M',
        model: 'SC-APC-3M',
        category: 'Fiber Accessories',
        description: 'Single-mode simplex patch cord for customer ONT connections.',
        lowStockThreshold: 25,
        isSerialized: false,
        isActive: true,
      },
      {
        id: seedUuid('20000001', 7),
        name: 'RJ45 Modular Connectors (Pack of 100)',
        sku: 'SKU-ACC-RJ45-100',
        model: 'RJ45-CAT6-100',
        category: 'Connectors',
        description: 'Gold-plated pass-through Cat6 modular plugs.',
        lowStockThreshold: 10,
        isSerialized: false,
        isActive: true,
      },
      {
        id: seedUuid('20000001', 8),
        name: 'Optical Splice Protection Sleeves (100pc)',
        sku: 'SKU-FBR-SLEEVE-100',
        model: 'SLV-60MM-100',
        category: 'Fiber Accessories',
        description: 'Heat-shrink fusion splice sleeves with stainless steel rod.',
        lowStockThreshold: 12,
        isSerialized: false,
        isActive: true,
      },
    ];

    for (const p of productSeed) {
      await db
        .insert(products)
        .values(p)
        .onConflictDoUpdate({
          target: products.sku,
          set: {
            name: p.name,
            model: p.model,
            category: p.category,
            description: p.description,
            lowStockThreshold: p.lowStockThreshold,
            isSerialized: p.isSerialized,
            isActive: p.isActive,
            updatedAt: now,
          },
        });
    }

    const seededProductRows = await db
      .select({ id: products.id, sku: products.sku })
      .from(products)
      .where(
        inArray(
          products.sku,
          productSeed.map((p) => p.sku),
        ),
      );
    const productIdBySku = new Map<string, string>(seededProductRows.map((p) => [p.sku, p.id]));
    const pid = (sku: string): string => {
      const id = productIdBySku.get(sku);
      if (!id) throw new Error(`Missing seeded product ID for ${sku}`);
      return id;
    };

    const pHuawei = pid('SKU-RTR-HG8245');
    const pTplink = pid('SKU-RTR-AX55');
    const pMikrotik = pid('SKU-RTR-HAPAC3');
    const pZte = pid('SKU-RTR-F670L');
    const pCat6 = pid('SKU-CBL-CAT6-100');
    const pFiberCord = pid('SKU-FBR-SCAPC-3M');
    const pRj45 = pid('SKU-ACC-RJ45-100');
    const pSleeves = pid('SKU-FBR-SLEEVE-100');

    // ─── 6. Warehouse Inventory (24 rows: 3 WH × 8 products) ──────────────────
    // MikroTik hAP ac3 (total 3 < 4) & Optical Splice Sleeves (total 7 < 12) intentionally low stock
    const inventoryMatrix = [
      { wh: warehouseIds.cairo, prod: pHuawei, qty: 18 },
      { wh: warehouseIds.giza, prod: pHuawei, qty: 12 },
      { wh: warehouseIds.alex, prod: pHuawei, qty: 8 },
      { wh: warehouseIds.cairo, prod: pTplink, qty: 14 },
      { wh: warehouseIds.giza, prod: pTplink, qty: 9 },
      { wh: warehouseIds.alex, prod: pTplink, qty: 7 },
      { wh: warehouseIds.cairo, prod: pMikrotik, qty: 2 },
      { wh: warehouseIds.giza, prod: pMikrotik, qty: 1 },
      { wh: warehouseIds.alex, prod: pMikrotik, qty: 0 },
      { wh: warehouseIds.cairo, prod: pZte, qty: 16 },
      { wh: warehouseIds.giza, prod: pZte, qty: 11 },
      { wh: warehouseIds.alex, prod: pZte, qty: 6 },
      { wh: warehouseIds.cairo, prod: pCat6, qty: 28 },
      { wh: warehouseIds.giza, prod: pCat6, qty: 19 },
      { wh: warehouseIds.alex, prod: pCat6, qty: 14 },
      { wh: warehouseIds.cairo, prod: pFiberCord, qty: 45 },
      { wh: warehouseIds.giza, prod: pFiberCord, qty: 32 },
      { wh: warehouseIds.alex, prod: pFiberCord, qty: 24 },
      { wh: warehouseIds.cairo, prod: pRj45, qty: 22 },
      { wh: warehouseIds.giza, prod: pRj45, qty: 14 },
      { wh: warehouseIds.alex, prod: pRj45, qty: 11 },
      { wh: warehouseIds.cairo, prod: pSleeves, qty: 4 },
      { wh: warehouseIds.giza, prod: pSleeves, qty: 2 },
      { wh: warehouseIds.alex, prod: pSleeves, qty: 1 },
    ];

    for (const item of inventoryMatrix) {
      await db
        .insert(warehouseInventory)
        .values({
          warehouseId: item.wh,
          productId: item.prod,
          quantity: item.qty,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [warehouseInventory.warehouseId, warehouseInventory.productId],
          set: { quantity: item.qty, updatedAt: now },
        });
    }

    // ─── 7. Stock Movements (12) ──────────────────────────────────────────────
    await db
      .insert(stockMovements)
      .values([
        {
          id: seedUuid('20000002', 1),
          productId: pHuawei,
          warehouseId: warehouseIds.cairo,
          movementType: 'INBOUND_SUPPLIER',
          quantity: 25,
          supplierName: 'Egypt Telecom Supplies Co.',
          responsibleUserId: whCairoId,
          notes: 'Q4 opening shipment received in good condition',
          createdAt: new Date(now.getTime() - 12 * DAY_MS),
        },
        {
          id: seedUuid('20000002', 2),
          productId: pTplink,
          warehouseId: warehouseIds.cairo,
          movementType: 'INBOUND_SUPPLIER',
          quantity: 20,
          supplierName: 'NileTech Distribution',
          responsibleUserId: whCairoId,
          notes: 'Wi-Fi 6 upgrade stock delivery',
          createdAt: new Date(now.getTime() - 10 * DAY_MS),
        },
        {
          id: seedUuid('20000002', 3),
          productId: pZte,
          warehouseId: warehouseIds.giza,
          movementType: 'INBOUND_SUPPLIER',
          quantity: 15,
          supplierName: 'Delta Fiber Solutions',
          responsibleUserId: whGizaId,
          notes: 'Direct delivery to Giza branch',
          createdAt: new Date(now.getTime() - 8 * DAY_MS),
        },
        {
          id: seedUuid('20000002', 4),
          productId: pCat6,
          warehouseId: warehouseIds.cairo,
          movementType: 'INBOUND_SUPPLIER',
          quantity: 30,
          supplierName: 'El-Sewedy Cables Partner',
          responsibleUserId: whCairoId,
          notes: 'Bulk cable replenishment',
          createdAt: new Date(now.getTime() - 7 * DAY_MS),
        },
        {
          id: seedUuid('20000002', 5),
          productId: pFiberCord,
          warehouseId: warehouseIds.cairo,
          movementType: 'OUTBOUND_TECHNICIAN',
          quantity: 10,
          technicianId: techMahmoudId,
          responsibleUserId: whCairoId,
          notes: 'Issued for Nasr City FTTH installations',
          createdAt: new Date(now.getTime() - 5 * DAY_MS),
        },
        {
          id: seedUuid('20000002', 6),
          productId: pCat6,
          warehouseId: warehouseIds.giza,
          movementType: 'OUTBOUND_TECHNICIAN',
          quantity: 4,
          technicianId: techYoussefId,
          responsibleUserId: whGizaId,
          notes: 'Issued for Mohandessin office wiring',
          createdAt: new Date(now.getTime() - 4 * DAY_MS),
        },
        {
          id: seedUuid('20000002', 7),
          productId: pRj45,
          warehouseId: warehouseIds.alex,
          movementType: 'OUTBOUND_TECHNICIAN',
          quantity: 3,
          technicianId: techHossamId,
          responsibleUserId: adminId,
          notes: 'Weekly field maintenance kit',
          createdAt: new Date(now.getTime() - 3 * DAY_MS),
        },
        {
          id: seedUuid('20000002', 8),
          productId: pFiberCord,
          warehouseId: warehouseIds.cairo,
          movementType: 'RETURN_TECHNICIAN',
          quantity: 3,
          technicianId: techOmarId,
          responsibleUserId: whCairoId,
          notes: 'Unused cords returned after cancelled job',
          createdAt: new Date(now.getTime() - 2 * DAY_MS),
        },
        {
          id: seedUuid('20000002', 9),
          productId: pCat6,
          warehouseId: warehouseIds.giza,
          movementType: 'RETURN_TECHNICIAN',
          quantity: 1,
          technicianId: techKarimId,
          responsibleUserId: whGizaId,
          notes: 'Unopened box returned from Dokki deployment',
          createdAt: new Date(now.getTime() - 1 * DAY_MS),
        },
        {
          id: seedUuid('20000002', 10),
          productId: pHuawei,
          warehouseId: warehouseIds.alex,
          movementType: 'TRANSFER_WAREHOUSE',
          quantity: 8,
          responsibleUserId: whCairoId,
          notes: 'Transferred from Cairo Main Warehouse to Alexandria Regional',
          createdAt: new Date(now.getTime() - 6 * DAY_MS),
        },
        {
          id: seedUuid('20000002', 11),
          productId: pSleeves,
          warehouseId: warehouseIds.cairo,
          movementType: 'ADJUSTMENT',
          quantity: -3,
          responsibleUserId: adminId,
          notes: 'Cycle count discrepancy corrected during audit',
          createdAt: new Date(now.getTime() - 2 * DAY_MS),
        },
        {
          id: seedUuid('20000002', 12),
          productId: pMikrotik,
          warehouseId: warehouseIds.giza,
          movementType: 'ADJUSTMENT',
          quantity: -1,
          responsibleUserId: adminId,
          notes: 'Moved damaged unit to repair bench',
          createdAt: new Date(now.getTime() - 1 * DAY_MS),
        },
      ])
      .onConflictDoNothing();

    // ─── 8. Customers (12) ────────────────────────────────────────────────────
    const customerIds = Array.from({ length: 12 }, (_, idx) => seedUuid('30000001', idx + 1));

    const customerSeed = [
      {
        id: customerIds[0],
        name: 'Tamer Hosny Abdallah',
        phone: '+201223334401',
        address: '15 Makram Ebeid St, Nasr City, Cairo',
        gpsLat: 30.0628,
        gpsLng: 31.3442,
        status: 'ACTIVE' as const,
      },
      {
        id: customerIds[1],
        name: 'Rania Mahmoud El-Gamal',
        phone: '+201223334402',
        address: '42 Road 9, Maadi, Cairo',
        gpsLat: 29.9602,
        gpsLng: 31.2569,
        status: 'ACTIVE' as const,
      },
      {
        id: customerIds[2],
        name: 'Al-Nour Medical Center',
        phone: '+201223334403',
        address: '88 El-Merghany St, Heliopolis, Cairo',
        gpsLat: 30.0882,
        gpsLng: 31.3264,
        status: 'ACTIVE' as const,
      },
      {
        id: customerIds[3],
        name: 'Hany Shaker Mansour',
        phone: '+201223334404',
        address: 'Villa 12, Fifth Settlement, New Cairo',
        gpsLat: 30.0254,
        gpsLng: 31.4913,
        status: 'ACTIVE' as const,
      },
      {
        id: customerIds[4],
        name: 'Mona Zaki Trading Co.',
        phone: '+201223334405',
        address: '9 Brazil St, Zamalek, Cairo',
        gpsLat: 30.0616,
        gpsLng: 31.2205,
        status: 'ACTIVE' as const,
      },
      {
        id: customerIds[5],
        name: 'Amr Diab Cafe & Lounge',
        phone: '+201223334406',
        address: '21 Shehab St, Mohandessin, Giza',
        gpsLat: 30.0562,
        gpsLng: 31.2018,
        status: 'ACTIVE' as const,
      },
      {
        id: customerIds[6],
        name: 'Dina El-Sherbiny',
        phone: '+201223334407',
        address: '33 Mesaha Square, Dokki, Giza',
        gpsLat: 30.0385,
        gpsLng: 31.2116,
        status: 'ACTIVE' as const,
      },
      {
        id: customerIds[7],
        name: 'Zayed Innovation Hub',
        phone: '+201223334408',
        address: 'District 7, Sheikh Zayed, Giza',
        gpsLat: 30.0445,
        gpsLng: 30.9855,
        status: 'ACTIVE' as const,
      },
      {
        id: customerIds[8],
        name: 'Wael Kfoury Logistics',
        phone: '+201223334409',
        address: 'Central Axis, 6th of October, Giza',
        gpsLat: 29.9737,
        gpsLng: 30.9412,
        status: 'ACTIVE' as const,
      },
      {
        id: customerIds[9],
        name: 'Alex Marina Apartments',
        phone: '+201223334410',
        address: '104 Victor Emanuel Square, Smouha, Alexandria',
        gpsLat: 31.2114,
        gpsLng: 29.9416,
        status: 'ACTIVE' as const,
      },
      {
        id: customerIds[10],
        name: 'Mediterranean Seafood Grill',
        phone: '+201223334411',
        address: '18 Corniche Rd, Gleem, Alexandria',
        gpsLat: 31.2392,
        gpsLng: 29.9612,
        status: 'SUSPENDED' as const,
      },
      {
        id: customerIds[11],
        name: 'Old Nile Bookshop (Closed)',
        phone: '+201223334412',
        address: '5 Kasr El-Nil St, Downtown, Cairo',
        gpsLat: 30.0478,
        gpsLng: 31.2389,
        status: 'INACTIVE' as const,
      },
    ];

    await db.insert(customers).values(customerSeed).onConflictDoNothing();

    // ─── 9. Routers (18 — covers all 8 statuses & all 3 physical conditions) ───
    const routerIds = Array.from({ length: 18 }, (_, idx) => seedUuid('40000001', idx + 1));

    const routerSeed = [
      // 5 AVAILABLE
      {
        id: routerIds[0],
        serialNumber: 'FHD-HG8245-0001',
        productId: pHuawei,
        status: 'AVAILABLE' as const,
        physicalCondition: 'SERVICEABLE' as const,
        warehouseId: warehouseIds.cairo,
        externalLocation: null,
        notes: 'Ready for morning dispatch',
      },
      {
        id: routerIds[1],
        serialNumber: 'FHD-HG8245-0002',
        productId: pHuawei,
        status: 'AVAILABLE' as const,
        physicalCondition: 'SERVICEABLE' as const,
        warehouseId: warehouseIds.cairo,
        externalLocation: null,
        notes: 'Tested firmware v3.2',
      },
      {
        id: routerIds[2],
        serialNumber: 'FHD-AX55-0003',
        productId: pTplink,
        status: 'AVAILABLE' as const,
        physicalCondition: 'SERVICEABLE' as const,
        warehouseId: warehouseIds.giza,
        externalLocation: null,
        notes: 'Ready in Giza rack B2',
      },
      {
        id: routerIds[3],
        serialNumber: 'FHD-F670L-0004',
        productId: pZte,
        status: 'AVAILABLE' as const,
        physicalCondition: 'SERVICEABLE' as const,
        warehouseId: warehouseIds.alex,
        externalLocation: null,
        notes: 'Sealed retail unit',
      },
      {
        id: routerIds[4],
        serialNumber: 'FHD-HAPAC3-0005',
        productId: pMikrotik,
        status: 'AVAILABLE' as const,
        physicalCondition: 'SERVICEABLE' as const,
        warehouseId: warehouseIds.cairo,
        externalLocation: null,
        notes: 'Reserved for enterprise packages',
      },
      // 4 ASSIGNED_TO_TECHNICIAN
      {
        id: routerIds[5],
        serialNumber: 'FHD-HG8245-0006',
        productId: pHuawei,
        status: 'ASSIGNED_TO_TECHNICIAN' as const,
        physicalCondition: 'SERVICEABLE' as const,
        warehouseId: null,
        externalLocation: null,
        notes: 'Carried by Mahmoud Hassan for today installations',
      },
      {
        id: routerIds[6],
        serialNumber: 'FHD-AX55-0007',
        productId: pTplink,
        status: 'ASSIGNED_TO_TECHNICIAN' as const,
        physicalCondition: 'SERVICEABLE' as const,
        warehouseId: null,
        externalLocation: null,
        notes: 'Carried by Omar Farouk',
      },
      {
        id: routerIds[7],
        serialNumber: 'FHD-F670L-0008',
        productId: pZte,
        status: 'ASSIGNED_TO_TECHNICIAN' as const,
        physicalCondition: 'SERVICEABLE' as const,
        warehouseId: null,
        externalLocation: null,
        notes: 'Carried by Youssef Ibrahim',
      },
      {
        id: routerIds[8],
        serialNumber: 'FHD-HAPAC3-0009',
        productId: pMikrotik,
        status: 'ASSIGNED_TO_TECHNICIAN' as const,
        physicalCondition: 'SERVICEABLE' as const,
        warehouseId: null,
        externalLocation: null,
        notes: 'Carried by Karim Nabil',
      },
      // 4 INSTALLED_AT_CUSTOMER
      {
        id: routerIds[9],
        serialNumber: 'FHD-HG8245-0010',
        productId: pHuawei,
        status: 'INSTALLED_AT_CUSTOMER' as const,
        physicalCondition: 'SERVICEABLE' as const,
        warehouseId: null,
        externalLocation: null,
        notes: 'Installed at Tamer Hosny Abdallah',
      },
      {
        id: routerIds[10],
        serialNumber: 'FHD-AX55-0011',
        productId: pTplink,
        status: 'INSTALLED_AT_CUSTOMER' as const,
        physicalCondition: 'SERVICEABLE' as const,
        warehouseId: null,
        externalLocation: null,
        notes: 'Installed at Al-Nour Medical Center',
      },
      {
        id: routerIds[11],
        serialNumber: 'FHD-F670L-0012',
        productId: pZte,
        status: 'INSTALLED_AT_CUSTOMER' as const,
        physicalCondition: 'SERVICEABLE' as const,
        warehouseId: null,
        externalLocation: null,
        notes: 'Installed at Amr Diab Cafe & Lounge',
      },
      {
        id: routerIds[12],
        serialNumber: 'FHD-HG8245-0013',
        productId: pHuawei,
        status: 'INSTALLED_AT_CUSTOMER' as const,
        physicalCondition: 'SERVICEABLE' as const,
        warehouseId: null,
        externalLocation: null,
        notes: 'Installed at Alex Marina Apartments',
      },
      // 1 RETURNED
      {
        id: routerIds[13],
        serialNumber: 'FHD-AX55-0014',
        productId: pTplink,
        status: 'RETURNED' as const,
        physicalCondition: 'SERVICEABLE' as const,
        warehouseId: warehouseIds.cairo,
        externalLocation: null,
        notes: 'Returned from Old Nile Bookshop closure; awaiting restock check',
      },
      // 1 DAMAGED
      {
        id: routerIds[14],
        serialNumber: 'FHD-F670L-0015',
        productId: pZte,
        status: 'DAMAGED' as const,
        physicalCondition: 'DAMAGED' as const,
        warehouseId: warehouseIds.giza,
        externalLocation: null,
        notes: 'Power surge damage on WAN port',
      },
      // 1 UNDER_REPAIR
      {
        id: routerIds[15],
        serialNumber: 'FHD-HAPAC3-0016',
        productId: pMikrotik,
        status: 'UNDER_REPAIR' as const,
        physicalCondition: 'UNDER_REPAIR' as const,
        warehouseId: null,
        externalLocation: 'Cairo Telecom Repair Center - Nasr City',
        notes: 'Sent for antenna connector replacement',
      },
      // 1 LOST
      {
        id: routerIds[16],
        serialNumber: 'FHD-HG8245-0017',
        productId: pHuawei,
        status: 'LOST' as const,
        physicalCondition: 'SERVICEABLE' as const,
        warehouseId: null,
        externalLocation: null,
        notes: 'Reported missing during site handover; audit ticket opened',
      },
      // 1 DECOMMISSIONED
      {
        id: routerIds[17],
        serialNumber: 'FHD-F670L-0018',
        productId: pZte,
        status: 'DECOMMISSIONED' as const,
        physicalCondition: 'DAMAGED' as const,
        warehouseId: warehouseIds.cairo,
        externalLocation: null,
        notes: 'Beyond economical repair; marked for e-waste recycling',
      },
    ];

    await db.insert(routers).values(routerSeed).onConflictDoNothing();

    // ─── 10. Router Assignments (active + released history) ───────────────────
    await db
      .insert(routerAssignments)
      .values([
        // Active WAREHOUSE custody for AVAILABLE & RETURNED
        {
          id: seedUuid('40000002', 1),
          routerId: routerIds[0],
          holderType: 'WAREHOUSE',
          warehouseId: warehouseIds.cairo,
          assignedBy: whCairoId,
          notes: 'Checked into Cairo Main',
          assignedAt: new Date(now.getTime() - 10 * DAY_MS),
          releasedAt: null,
        },
        {
          id: seedUuid('40000002', 2),
          routerId: routerIds[1],
          holderType: 'WAREHOUSE',
          warehouseId: warehouseIds.cairo,
          assignedBy: whCairoId,
          notes: 'Checked into Cairo Main',
          assignedAt: new Date(now.getTime() - 10 * DAY_MS),
          releasedAt: null,
        },
        {
          id: seedUuid('40000002', 3),
          routerId: routerIds[2],
          holderType: 'WAREHOUSE',
          warehouseId: warehouseIds.giza,
          assignedBy: whGizaId,
          notes: 'Checked into Giza Branch',
          assignedAt: new Date(now.getTime() - 9 * DAY_MS),
          releasedAt: null,
        },
        {
          id: seedUuid('40000002', 4),
          routerId: routerIds[3],
          holderType: 'WAREHOUSE',
          warehouseId: warehouseIds.alex,
          assignedBy: adminId,
          notes: 'Checked into Alexandria Regional',
          assignedAt: new Date(now.getTime() - 6 * DAY_MS),
          releasedAt: null,
        },
        {
          id: seedUuid('40000002', 5),
          routerId: routerIds[4],
          holderType: 'WAREHOUSE',
          warehouseId: warehouseIds.cairo,
          assignedBy: whCairoId,
          notes: 'Checked into Cairo Main',
          assignedAt: new Date(now.getTime() - 8 * DAY_MS),
          releasedAt: null,
        },
        {
          id: seedUuid('40000002', 6),
          routerId: routerIds[13],
          holderType: 'WAREHOUSE',
          warehouseId: warehouseIds.cairo,
          assignedBy: whCairoId,
          notes: 'Returned to warehouse intake shelf',
          assignedAt: new Date(now.getTime() - 1 * DAY_MS),
          releasedAt: null,
        },
        // Active TECHNICIAN custody for ASSIGNED_TO_TECHNICIAN
        {
          id: seedUuid('40000002', 7),
          routerId: routerIds[5],
          holderType: 'TECHNICIAN',
          technicianId: techMahmoudId,
          assignedBy: whCairoId,
          notes: 'Dispatched with morning kit',
          assignedAt: cairoLocalToUtc(today, 8, 55),
          releasedAt: null,
        },
        {
          id: seedUuid('40000002', 8),
          routerId: routerIds[6],
          holderType: 'TECHNICIAN',
          technicianId: techOmarId,
          assignedBy: whCairoId,
          notes: 'Dispatched for Heliopolis job',
          assignedAt: cairoLocalToUtc(today, 9, 16),
          releasedAt: null,
        },
        {
          id: seedUuid('40000002', 9),
          routerId: routerIds[7],
          holderType: 'TECHNICIAN',
          technicianId: techYoussefId,
          assignedBy: whGizaId,
          notes: 'Dispatched for Dokki job',
          assignedAt: cairoLocalToUtc(today, 9, 0),
          releasedAt: null,
        },
        {
          id: seedUuid('40000002', 10),
          routerId: routerIds[8],
          holderType: 'TECHNICIAN',
          technicianId: techKarimId,
          assignedBy: whGizaId,
          notes: 'Dispatched for Sheikh Zayed enterprise setup',
          assignedAt: cairoLocalToUtc(today, 9, 5),
          releasedAt: null,
        },
        // Prior released TECHNICIAN custody + active CUSTOMER custody for INSTALLED_AT_CUSTOMER
        {
          id: seedUuid('40000002', 11),
          routerId: routerIds[9],
          holderType: 'TECHNICIAN',
          technicianId: techMahmoudId,
          assignedBy: whCairoId,
          notes: 'Picked up for installation',
          assignedAt: new Date(now.getTime() - 4 * DAY_MS),
          releasedAt: new Date(now.getTime() - 3 * DAY_MS),
        },
        {
          id: seedUuid('40000002', 12),
          routerId: routerIds[9],
          holderType: 'CUSTOMER',
          customerId: customerIds[0],
          assignedBy: techMahmoudId,
          notes: 'Installed and verified online',
          assignedAt: new Date(now.getTime() - 3 * DAY_MS),
          releasedAt: null,
        },
        {
          id: seedUuid('40000002', 13),
          routerId: routerIds[10],
          holderType: 'TECHNICIAN',
          technicianId: techOmarId,
          assignedBy: whCairoId,
          notes: 'Picked up for medical center install',
          assignedAt: new Date(now.getTime() - 3 * DAY_MS),
          releasedAt: new Date(now.getTime() - 2 * DAY_MS),
        },
        {
          id: seedUuid('40000002', 14),
          routerId: routerIds[10],
          holderType: 'CUSTOMER',
          customerId: customerIds[2],
          assignedBy: techOmarId,
          notes: 'Installed at reception rack',
          assignedAt: new Date(now.getTime() - 2 * DAY_MS),
          releasedAt: null,
        },
        {
          id: seedUuid('40000002', 15),
          routerId: routerIds[11],
          holderType: 'CUSTOMER',
          customerId: customerIds[5],
          assignedBy: techYoussefId,
          notes: 'Installed at Mohandessin cafe',
          assignedAt: new Date(now.getTime() - 2 * DAY_MS),
          releasedAt: null,
        },
        {
          id: seedUuid('40000002', 16),
          routerId: routerIds[12],
          holderType: 'CUSTOMER',
          customerId: customerIds[9],
          assignedBy: techHossamId,
          notes: 'Installed in Alexandria building MDF',
          assignedAt: new Date(now.getTime() - 1 * DAY_MS),
          releasedAt: null,
        },
      ])
      .onConflictDoNothing();

    // ─── 11. Router Condition History (4) ─────────────────────────────────────
    await db
      .insert(routerConditionHistory)
      .values([
        {
          id: seedUuid('40000003', 1),
          routerId: routerIds[14],
          fromCondition: 'SERVICEABLE',
          toCondition: 'DAMAGED',
          fromWarehouseId: warehouseIds.giza,
          toWarehouseId: warehouseIds.giza,
          externalLocation: null,
          reason: 'WAN port failed diagnostics after power surge',
          changedBy: whGizaId,
          createdAt: new Date(now.getTime() - 4 * DAY_MS),
        },
        {
          id: seedUuid('40000003', 2),
          routerId: routerIds[15],
          fromCondition: 'SERVICEABLE',
          toCondition: 'DAMAGED',
          fromWarehouseId: warehouseIds.cairo,
          toWarehouseId: warehouseIds.cairo,
          externalLocation: null,
          reason: 'Loose external SMA antenna connector',
          changedBy: whCairoId,
          createdAt: new Date(now.getTime() - 5 * DAY_MS),
        },
        {
          id: seedUuid('40000003', 3),
          routerId: routerIds[15],
          fromCondition: 'DAMAGED',
          toCondition: 'UNDER_REPAIR',
          fromWarehouseId: warehouseIds.cairo,
          toWarehouseId: null,
          externalLocation: 'Cairo Telecom Repair Center - Nasr City',
          reason: 'Dispatched to external repair center',
          changedBy: whCairoId,
          createdAt: new Date(now.getTime() - 3 * DAY_MS),
        },
        {
          id: seedUuid('40000003', 4),
          routerId: routerIds[17],
          fromCondition: 'UNDER_REPAIR',
          toCondition: 'DAMAGED',
          fromWarehouseId: null,
          toWarehouseId: warehouseIds.cairo,
          externalLocation: null,
          reason: 'Main board shorted beyond repair; returned for decommissioning',
          changedBy: adminId,
          createdAt: new Date(now.getTime() - 2 * DAY_MS),
        },
      ])
      .onConflictDoNothing();

    // ─── 12. Router Status History (11) ───────────────────────────────────────
    await db
      .insert(routerStatusHistory)
      .values([
        {
          id: seedUuid('40000004', 1),
          routerId: routerIds[5],
          fromStatus: 'AVAILABLE',
          toStatus: 'ASSIGNED_TO_TECHNICIAN',
          reason: 'Assigned to Mahmoud Hassan for morning route',
          changedBy: whCairoId,
          createdAt: cairoLocalToUtc(today, 8, 55),
        },
        {
          id: seedUuid('40000004', 2),
          routerId: routerIds[6],
          fromStatus: 'AVAILABLE',
          toStatus: 'ASSIGNED_TO_TECHNICIAN',
          reason: 'Assigned to Omar Farouk',
          changedBy: whCairoId,
          createdAt: cairoLocalToUtc(today, 9, 16),
        },
        {
          id: seedUuid('40000004', 3),
          routerId: routerIds[7],
          fromStatus: 'AVAILABLE',
          toStatus: 'ASSIGNED_TO_TECHNICIAN',
          reason: 'Assigned to Youssef Ibrahim',
          changedBy: whGizaId,
          createdAt: cairoLocalToUtc(today, 9, 0),
        },
        {
          id: seedUuid('40000004', 4),
          routerId: routerIds[8],
          fromStatus: 'AVAILABLE',
          toStatus: 'ASSIGNED_TO_TECHNICIAN',
          reason: 'Assigned to Karim Nabil',
          changedBy: whGizaId,
          createdAt: cairoLocalToUtc(today, 9, 5),
        },
        {
          id: seedUuid('40000004', 5),
          routerId: routerIds[9],
          fromStatus: 'AVAILABLE',
          toStatus: 'ASSIGNED_TO_TECHNICIAN',
          reason: 'Dispatched for Nasr City install',
          changedBy: whCairoId,
          createdAt: new Date(now.getTime() - 4 * DAY_MS),
        },
        {
          id: seedUuid('40000004', 6),
          routerId: routerIds[9],
          fromStatus: 'ASSIGNED_TO_TECHNICIAN',
          toStatus: 'INSTALLED_AT_CUSTOMER',
          reason: 'Completed installation ticket',
          changedBy: techMahmoudId,
          createdAt: new Date(now.getTime() - 3 * DAY_MS),
        },
        {
          id: seedUuid('40000004', 7),
          routerId: routerIds[13],
          fromStatus: 'INSTALLED_AT_CUSTOMER',
          toStatus: 'RETURNED',
          reason: 'Customer account deactivated; router collected',
          changedBy: whCairoId,
          createdAt: new Date(now.getTime() - 1 * DAY_MS),
        },
        {
          id: seedUuid('40000004', 8),
          routerId: routerIds[14],
          fromStatus: 'RETURNED',
          toStatus: 'DAMAGED',
          reason: 'Failed bench power test',
          changedBy: whGizaId,
          createdAt: new Date(now.getTime() - 4 * DAY_MS),
        },
        {
          id: seedUuid('40000004', 9),
          routerId: routerIds[15],
          fromStatus: 'DAMAGED',
          toStatus: 'UNDER_REPAIR',
          reason: 'Transferred to external service center',
          changedBy: whCairoId,
          createdAt: new Date(now.getTime() - 3 * DAY_MS),
        },
        {
          id: seedUuid('40000004', 10),
          routerId: routerIds[16],
          fromStatus: 'ASSIGNED_TO_TECHNICIAN',
          toStatus: 'LOST',
          reason: 'Unaccounted during handover audit',
          changedBy: adminId,
          createdAt: new Date(now.getTime() - 2 * DAY_MS),
        },
        {
          id: seedUuid('40000004', 11),
          routerId: routerIds[17],
          fromStatus: 'UNDER_REPAIR',
          toStatus: 'DECOMMISSIONED',
          reason: 'Confirmed irreparable by vendor',
          changedBy: adminId,
          createdAt: new Date(now.getTime() - 2 * DAY_MS),
        },
      ])
      .onConflictDoNothing();

    // ─── 13. IP Addresses (24: 12 FREE, 9 RESERVED, 3 archived FREE) ───────────
    const ipIds = Array.from({ length: 24 }, (_, idx) => seedUuid('50000001', idx + 1));
    const ipSeed = ipIds.map((id, idx) => {
      const address = `196.218.42.${10 + idx}`;
      if (idx < 9) {
        return {
          id,
          address,
          status: 'RESERVED' as const,
          isArchived: false,
          customerId: customerIds[idx],
          notes: `Allocated to ${customerSeed[idx].name}`,
        };
      }
      if (idx < 21) {
        return {
          id,
          address,
          status: 'FREE' as const,
          isArchived: false,
          customerId: null,
          notes: 'Public static IPv4 pool — ready for allocation',
        };
      }
      // Archived rows MUST have status FREE per ip_addresses_not_archived_reserved_check
      return {
        id,
        address,
        status: 'FREE' as const,
        isArchived: true,
        customerId: null,
        notes: 'Legacy subnet allocation retired from pool',
      };
    });

    await db.insert(ipAddresses).values(ipSeed).onConflictDoNothing();

    // ─── 14. IP History (14) ──────────────────────────────────────────────────
    const ipHistoryRows = [];
    for (let i = 0; i < 6; i++) {
      ipHistoryRows.push({
        id: seedUuid('50000002', i + 1),
        ipId: ipIds[i],
        fromStatus: 'FREE' as const,
        toStatus: 'RESERVED' as const,
        action: 'RESERVE' as const,
        reason: `Allocated for customer ${customerSeed[i].name}`,
        metadataBefore: { customerId: null },
        metadataAfter: { customerId: customerIds[i] },
        actorId: csId,
        createdAt: new Date(now.getTime() - (6 - i) * DAY_MS),
      });
    }
    ipHistoryRows.push(
      {
        id: seedUuid('50000002', 7),
        ipId: ipIds[9],
        fromStatus: 'FREE' as const,
        toStatus: 'FREE' as const,
        action: 'CREATE' as const,
        reason: 'Imported from Q4 static IPv4 range',
        metadataBefore: null,
        metadataAfter: { address: '196.218.42.19' },
        actorId: adminId,
        createdAt: new Date(now.getTime() - 14 * DAY_MS),
      },
      {
        id: seedUuid('50000002', 8),
        ipId: ipIds[10],
        fromStatus: 'RESERVED' as const,
        toStatus: 'FREE' as const,
        action: 'RELEASE' as const,
        reason: 'Auto-released on cancelled installation ticket',
        metadataBefore: { customerId: customerIds[11] },
        metadataAfter: { customerId: null },
        actorId: csId,
        createdAt: new Date(now.getTime() - 2 * DAY_MS),
      },
      {
        id: seedUuid('50000002', 9),
        ipId: ipIds[11],
        fromStatus: 'FREE' as const,
        toStatus: 'FREE' as const,
        action: 'UPDATE_METADATA' as const,
        reason: 'Updated pool description for enterprise tier',
        metadataBefore: { notes: 'General pool' },
        metadataAfter: { notes: 'Public static IPv4 pool — ready for allocation' },
        actorId: adminId,
        createdAt: new Date(now.getTime() - 3 * DAY_MS),
      },
      {
        id: seedUuid('50000002', 10),
        ipId: ipIds[21],
        fromStatus: 'FREE' as const,
        toStatus: 'FREE' as const,
        action: 'ARCHIVE' as const,
        reason: 'Retired from active allocation pool',
        metadataBefore: { isArchived: false },
        metadataAfter: { isArchived: true },
        actorId: adminId,
        createdAt: new Date(now.getTime() - 9 * DAY_MS),
      },
      {
        id: seedUuid('50000002', 11),
        ipId: ipIds[22],
        fromStatus: 'FREE' as const,
        toStatus: 'FREE' as const,
        action: 'ARCHIVE' as const,
        reason: 'Reserved for internal monitoring',
        metadataBefore: { isArchived: false },
        metadataAfter: { isArchived: true },
        actorId: adminId,
        createdAt: new Date(now.getTime() - 9 * DAY_MS),
      },
      {
        id: seedUuid('50000002', 12),
        ipId: ipIds[23],
        fromStatus: 'FREE' as const,
        toStatus: 'FREE' as const,
        action: 'ARCHIVE' as const,
        reason: 'Legacy routing range deprecated',
        metadataBefore: { isArchived: false },
        metadataAfter: { isArchived: true },
        actorId: adminId,
        createdAt: new Date(now.getTime() - 9 * DAY_MS),
      },
    );
    await db.insert(ipHistory).values(ipHistoryRows).onConflictDoNothing();

    // ─── 15. Tickets (18) ─────────────────────────────────────────────────────
    const ticketIds = Array.from({ length: 18 }, (_, idx) => seedUuid('60000001', idx + 1));

    const ticketSeed = [
      // 6 COMPLETED (4 INSTALLATION completed this month for equity metrics)
      {
        id: ticketIds[0],
        ticketNumber: `TCK-${d1Prefix}-0001`,
        customerId: customerIds[0],
        type: 'INSTALLATION' as const,
        priority: 'MEDIUM' as const,
        status: 'COMPLETED' as const,
        description: 'New FTTH 100Mbps residential installation and Wi-Fi setup.',
        assignedTechnicianId: techMahmoudId,
        assignedRouterId: routerIds[9],
        assignedIpId: ipIds[0],
        assignedAt: new Date(now.getTime() - 3 * DAY_MS - 4 * 3600_000),
        startedAt: new Date(now.getTime() - 3 * DAY_MS - 2 * 3600_000),
        completedAt: new Date(now.getTime() - 3 * DAY_MS),
        customerRating: 5,
        ratingFeedback: 'Fast, clean cabling and polite technician.',
        ratedBy: csId,
        ratedAt: new Date(now.getTime() - 3 * DAY_MS + 3600_000),
        createdByUserId: csId,
        createdAt: new Date(now.getTime() - 4 * DAY_MS),
      },
      {
        id: ticketIds[1],
        ticketNumber: `TCK-${d1Prefix}-0002`,
        customerId: customerIds[2],
        type: 'INSTALLATION' as const,
        priority: 'HIGH' as const,
        status: 'COMPLETED' as const,
        description: 'Dedicated fiber line for Al-Nour Medical Center reception.',
        assignedTechnicianId: techOmarId,
        assignedRouterId: routerIds[10],
        assignedIpId: ipIds[2],
        assignedAt: new Date(now.getTime() - 2 * DAY_MS - 5 * 3600_000),
        startedAt: new Date(now.getTime() - 2 * DAY_MS - 3 * 3600_000),
        completedAt: new Date(now.getTime() - 2 * DAY_MS),
        customerRating: 5,
        ratingFeedback: 'Zero downtime during clinic hours. Excellent job.',
        ratedBy: csId,
        ratedAt: new Date(now.getTime() - 2 * DAY_MS + 3600_000),
        createdByUserId: csId,
        createdAt: new Date(now.getTime() - 3 * DAY_MS),
      },
      {
        id: ticketIds[2],
        ticketNumber: `TCK-${d1Prefix}-0003`,
        customerId: customerIds[5],
        type: 'INSTALLATION' as const,
        priority: 'MEDIUM' as const,
        status: 'COMPLETED' as const,
        description: 'Business static IP fiber installation for cafe POS and guest Wi-Fi.',
        assignedTechnicianId: techYoussefId,
        assignedRouterId: routerIds[11],
        assignedIpId: ipIds[5],
        assignedAt: new Date(now.getTime() - 2 * DAY_MS - 4 * 3600_000),
        startedAt: new Date(now.getTime() - 2 * DAY_MS - 2 * 3600_000),
        completedAt: new Date(now.getTime() - 2 * DAY_MS),
        customerRating: 4,
        ratingFeedback: 'Working smoothly, slight delay arriving.',
        ratedBy: csGizaId,
        ratedAt: new Date(now.getTime() - 2 * DAY_MS + 7200_000),
        createdByUserId: csGizaId,
        createdAt: new Date(now.getTime() - 3 * DAY_MS),
      },
      {
        id: ticketIds[3],
        ticketNumber: `TCK-${d1Prefix}-0004`,
        customerId: customerIds[9],
        type: 'INSTALLATION' as const,
        priority: 'HIGH' as const,
        status: 'COMPLETED' as const,
        description: 'Install Huawei GPON ONT inside Smouha building MDF.',
        assignedTechnicianId: techHossamId,
        assignedRouterId: routerIds[12],
        assignedIpId: ipIds[8],
        assignedAt: new Date(now.getTime() - 1 * DAY_MS - 5 * 3600_000),
        startedAt: new Date(now.getTime() - 1 * DAY_MS - 3 * 3600_000),
        completedAt: new Date(now.getTime() - 1 * DAY_MS),
        customerRating: 5,
        ratingFeedback: 'Signal strength optimal across all floors.',
        ratedBy: csId,
        ratedAt: new Date(now.getTime() - 1 * DAY_MS + 3600_000),
        createdByUserId: csId,
        createdAt: new Date(now.getTime() - 2 * DAY_MS),
      },
      {
        id: ticketIds[4],
        ticketNumber: `TCK-${d1Prefix}-0005`,
        customerId: customerIds[1],
        type: 'TECHNICAL_ISSUE' as const,
        priority: 'HIGH' as const,
        status: 'COMPLETED' as const,
        description: 'Intermittent packet loss reported on Maadi line during evening peak.',
        assignedTechnicianId: techMahmoudId,
        assignedRouterId: null,
        assignedIpId: ipIds[1],
        assignedAt: new Date(now.getTime() - 1 * DAY_MS - 6 * 3600_000),
        startedAt: new Date(now.getTime() - 1 * DAY_MS - 4 * 3600_000),
        completedAt: new Date(now.getTime() - 1 * DAY_MS - 2 * 3600_000),
        customerRating: 4,
        ratingFeedback: 'Replaced SC/APC patch cord and line stabilized.',
        ratedBy: csId,
        ratedAt: new Date(now.getTime() - 1 * DAY_MS),
        createdByUserId: csId,
        createdAt: new Date(now.getTime() - 2 * DAY_MS),
      },
      {
        id: ticketIds[5],
        ticketNumber: `TCK-${d1Prefix}-0006`,
        customerId: customerIds[4],
        type: 'MAINTENANCE' as const,
        priority: 'LOW' as const,
        status: 'COMPLETED' as const,
        description: 'Quarterly optical power inspection and rack dusting in Zamalek office.',
        assignedTechnicianId: techMostafaId,
        assignedRouterId: null,
        assignedIpId: ipIds[4],
        assignedAt: new Date(now.getTime() - 1 * DAY_MS - 4 * 3600_000),
        startedAt: new Date(now.getTime() - 1 * DAY_MS - 3 * 3600_000),
        completedAt: new Date(now.getTime() - 1 * DAY_MS - 1 * 3600_000),
        customerRating: 3,
        ratingFeedback: 'Routine maintenance completed as scheduled.',
        ratedBy: csId,
        ratedAt: new Date(now.getTime() - 1 * DAY_MS + 1800_000),
        createdByUserId: csId,
        createdAt: new Date(now.getTime() - 2 * DAY_MS),
      },
      // 4 IN_PROGRESS (linked to live technicians)
      {
        id: ticketIds[6],
        ticketNumber: `TCK-${ticketDatePrefix}-0001`,
        customerId: customerIds[3],
        type: 'INSTALLATION' as const,
        priority: 'HIGH' as const,
        status: 'IN_PROGRESS' as const,
        description: 'New villa fiber drop and dual-band router deployment in Fifth Settlement.',
        assignedTechnicianId: techMahmoudId,
        assignedRouterId: routerIds[5],
        assignedIpId: ipIds[3],
        assignedAt: cairoLocalToUtc(today, 9, 5),
        startedAt: cairoLocalToUtc(today, 10, 15),
        createdByUserId: csId,
        createdAt: cairoLocalToUtc(today, 8, 10),
      },
      {
        id: ticketIds[7],
        ticketNumber: `TCK-${ticketDatePrefix}-0002`,
        customerId: customerIds[2],
        type: 'TECHNICAL_ISSUE' as const,
        priority: 'URGENT' as const,
        status: 'IN_PROGRESS' as const,
        description: 'Backup link failing over unexpectedly; urgent optical attenuation check.',
        assignedTechnicianId: techOmarId,
        assignedRouterId: routerIds[6],
        assignedIpId: null,
        assignedAt: cairoLocalToUtc(today, 9, 20),
        startedAt: cairoLocalToUtc(today, 10, 5),
        createdByUserId: csId,
        createdAt: cairoLocalToUtc(today, 8, 45),
      },
      {
        id: ticketIds[8],
        ticketNumber: `TCK-${ticketDatePrefix}-0003`,
        customerId: customerIds[6],
        type: 'MAINTENANCE' as const,
        priority: 'MEDIUM' as const,
        status: 'IN_PROGRESS' as const,
        description: 'Replace aging patch cord and verify speed test on Dokki account.',
        assignedTechnicianId: techYoussefId,
        assignedRouterId: routerIds[7],
        assignedIpId: ipIds[6],
        assignedAt: cairoLocalToUtc(today, 9, 10),
        startedAt: cairoLocalToUtc(today, 10, 30),
        createdByUserId: csGizaId,
        createdAt: cairoLocalToUtc(today, 8, 0),
      },
      {
        id: ticketIds[9],
        ticketNumber: `TCK-${ticketDatePrefix}-0004`,
        customerId: customerIds[7],
        type: 'COMPLAINT' as const,
        priority: 'HIGH' as const,
        status: 'IN_PROGRESS' as const,
        description: 'Customer reports slow upload speeds during video conferences.',
        assignedTechnicianId: techKarimId,
        assignedRouterId: routerIds[8],
        assignedIpId: ipIds[7],
        assignedAt: cairoLocalToUtc(today, 9, 12),
        startedAt: cairoLocalToUtc(today, 10, 20),
        createdByUserId: csGizaId,
        createdAt: cairoLocalToUtc(today, 8, 15),
      },
      // 3 ASSIGNED
      {
        id: ticketIds[10],
        ticketNumber: `TCK-${ticketDatePrefix}-0005`,
        customerId: customerIds[8],
        type: 'INSTALLATION' as const,
        priority: 'MEDIUM' as const,
        status: 'ASSIGNED' as const,
        description: 'Connect warehouse office in 6th of October to 200Mbps package.',
        assignedTechnicianId: techKarimId,
        assignedAt: cairoLocalToUtc(today, 9, 30),
        createdByUserId: csGizaId,
        createdAt: cairoLocalToUtc(today, 8, 5),
      },
      {
        id: ticketIds[11],
        ticketNumber: `TCK-${ticketDatePrefix}-0006`,
        customerId: customerIds[1],
        type: 'COMPLAINT' as const,
        priority: 'MEDIUM' as const,
        status: 'ASSIGNED' as const,
        description: 'Follow-up check requested after yesterday patch cord replacement.',
        assignedTechnicianId: techMostafaId,
        assignedAt: cairoLocalToUtc(today, 9, 35),
        createdByUserId: csId,
        createdAt: cairoLocalToUtc(today, 8, 25),
      },
      {
        id: ticketIds[12],
        ticketNumber: `TCK-${ticketDatePrefix}-0007`,
        customerId: customerIds[9],
        type: 'MAINTENANCE' as const,
        priority: 'LOW' as const,
        status: 'ASSIGNED' as const,
        description: 'Label fiber patch panel ports in Smouha building.',
        assignedTechnicianId: techSherifId,
        assignedAt: cairoLocalToUtc(today, 9, 40),
        createdByUserId: csId,
        createdAt: cairoLocalToUtc(today, 8, 30),
      },
      // 4 PENDING (first 3 have PROPOSED suggestions in today's morning batch)
      {
        id: ticketIds[13],
        ticketNumber: `TCK-${ticketDatePrefix}-0008`,
        customerId: customerIds[0],
        type: 'INSTALLATION' as const,
        priority: 'HIGH' as const,
        status: 'PENDING' as const,
        description: 'Secondary apartment floor FTTH installation.',
        createdByUserId: csId,
        createdAt: new Date(now.getTime() - 6 * 3600_000),
      },
      {
        id: ticketIds[14],
        ticketNumber: `TCK-${ticketDatePrefix}-0009`,
        customerId: customerIds[5],
        type: 'TECHNICAL_ISSUE' as const,
        priority: 'URGENT' as const,
        status: 'PENDING' as const,
        description: 'POS terminal losing local gateway intermittently.',
        createdByUserId: csGizaId,
        createdAt: new Date(now.getTime() - 5 * 3600_000),
      },
      {
        id: ticketIds[15],
        ticketNumber: `TCK-${ticketDatePrefix}-0010`,
        customerId: customerIds[4],
        type: 'COMPLAINT' as const,
        priority: 'MEDIUM' as const,
        status: 'PENDING' as const,
        description: 'Billing speed tier upgraded; verify router profile sync.',
        createdByUserId: csId,
        createdAt: new Date(now.getTime() - 4 * 3600_000),
      },
      {
        id: ticketIds[16],
        ticketNumber: `TCK-${ticketDatePrefix}-0011`,
        customerId: customerIds[10],
        type: 'MAINTENANCE' as const,
        priority: 'LOW' as const,
        status: 'PENDING' as const,
        description: 'Inspect outdoor fiber drop before account reactivation.',
        createdByUserId: csId,
        createdAt: new Date(now.getTime() - 2 * 3600_000),
      },
      // 1 CANCELLED
      {
        id: ticketIds[17],
        ticketNumber: `TCK-${d1Prefix}-0007`,
        customerId: customerIds[11],
        type: 'INSTALLATION' as const,
        priority: 'LOW' as const,
        status: 'CANCELLED' as const,
        description: 'Relocation installation request for Old Nile Bookshop.',
        cancelledAt: new Date(now.getTime() - 2 * DAY_MS),
        cancellationReason: 'Customer permanently closed branch location',
        cancelledBy: csId,
        createdByUserId: csId,
        createdAt: new Date(now.getTime() - 3 * DAY_MS),
      },
    ];

    await db.insert(tickets).values(ticketSeed).onConflictDoNothing();

    // ─── 16. Ticket Status History ────────────────────────────────────────────
    const statusHistoryRows = [];
    let shSeq = 1;
    for (let i = 0; i < 6; i++) {
      const t = ticketSeed[i];
      statusHistoryRows.push(
        {
          id: seedUuid('60000002', shSeq++),
          ticketId: t.id,
          fromStatus: 'PENDING' as const,
          toStatus: 'ASSIGNED' as const,
          changedBy: csId,
          reason: 'Confirmed from daily assignment batch',
          createdAt: t.assignedAt!,
        },
        {
          id: seedUuid('60000002', shSeq++),
          ticketId: t.id,
          fromStatus: 'ASSIGNED' as const,
          toStatus: 'IN_PROGRESS' as const,
          changedBy: t.assignedTechnicianId!,
          reason: 'Technician arrived on site and started work',
          createdAt: t.startedAt!,
        },
        {
          id: seedUuid('60000002', shSeq++),
          ticketId: t.id,
          fromStatus: 'IN_PROGRESS' as const,
          toStatus: 'COMPLETED' as const,
          changedBy: t.assignedTechnicianId!,
          reason: 'Work verified and signed off by subscriber',
          createdAt: t.completedAt!,
        },
      );
    }
    for (let i = 6; i < 10; i++) {
      const t = ticketSeed[i];
      statusHistoryRows.push(
        {
          id: seedUuid('60000002', shSeq++),
          ticketId: t.id,
          fromStatus: 'PENDING' as const,
          toStatus: 'ASSIGNED' as const,
          changedBy: csId,
          reason: 'Dispatched for today morning schedule',
          createdAt: t.assignedAt!,
        },
        {
          id: seedUuid('60000002', shSeq++),
          ticketId: t.id,
          fromStatus: 'ASSIGNED' as const,
          toStatus: 'IN_PROGRESS' as const,
          changedBy: t.assignedTechnicianId!,
          reason: 'Checked in at customer location',
          createdAt: t.startedAt!,
        },
      );
    }
    for (let i = 10; i < 13; i++) {
      const t = ticketSeed[i];
      statusHistoryRows.push({
        id: seedUuid('60000002', shSeq++),
        ticketId: t.id,
        fromStatus: 'PENDING' as const,
        toStatus: 'ASSIGNED' as const,
        changedBy: csId,
        reason: 'Assigned to field technician',
        createdAt: t.assignedAt!,
      });
    }
    statusHistoryRows.push({
      id: seedUuid('60000002', shSeq++),
      ticketId: ticketIds[17],
      fromStatus: 'PENDING' as const,
      toStatus: 'CANCELLED' as const,
      changedBy: csId,
      reason: 'Customer permanently closed branch location',
      createdAt: new Date(now.getTime() - 2 * DAY_MS),
    });

    await db.insert(ticketStatusHistory).values(statusHistoryRows).onConflictDoNothing();

    // ─── 17. Ticket Photos (4) ────────────────────────────────────────────────
    await db
      .insert(ticketPhotos)
      .values([
        {
          id: seedUuid('60000003', 1),
          ticketId: ticketIds[0],
          photoUrl: 'https://placehold.co/800x600/png?text=ONT+Installation+Tamer+Hosny',
          storageKey: 'demo/tickets/tck-0001-ont.png',
          mimeType: 'image/png',
          sizeBytes: 184320,
          uploadedBy: techMahmoudId,
          createdAt: new Date(now.getTime() - 3 * DAY_MS),
        },
        {
          id: seedUuid('60000003', 2),
          ticketId: ticketIds[1],
          photoUrl: 'https://placehold.co/800x600/png?text=Fiber+Rack+Al-Nour+Clinic',
          storageKey: 'demo/tickets/tck-0002-rack.png',
          mimeType: 'image/png',
          sizeBytes: 215040,
          uploadedBy: techOmarId,
          createdAt: new Date(now.getTime() - 2 * DAY_MS),
        },
        {
          id: seedUuid('60000003', 3),
          ticketId: ticketIds[2],
          photoUrl: 'https://placehold.co/800x600/png?text=Router+Speedtest+Cafe',
          storageKey: 'demo/tickets/tck-0003-speed.png',
          mimeType: 'image/png',
          sizeBytes: 162816,
          uploadedBy: techYoussefId,
          createdAt: new Date(now.getTime() - 2 * DAY_MS),
        },
        {
          id: seedUuid('60000003', 4),
          ticketId: ticketIds[3],
          photoUrl: 'https://placehold.co/800x600/png?text=MDF+Panel+Alex+Marina',
          storageKey: 'demo/tickets/tck-0004-mdf.png',
          mimeType: 'image/png',
          sizeBytes: 241152,
          uploadedBy: techHossamId,
          createdAt: new Date(now.getTime() - 1 * DAY_MS),
        },
      ])
      .onConflictDoNothing();

    // ─── 18. System Settings & History ────────────────────────────────────────
    const morningBatchSettingsValue = {
      enabled: true,
      cronTime: '08:00',
      weekdays: [0, 1, 2, 3, 4],
      dailyCap: 8,
      loadPenaltyKm: 3,
    };

    await db
      .insert(systemSettings)
      .values({
        key: 'dispatch.morning_batch',
        value: morningBatchSettingsValue,
        updatedBy: adminId,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: systemSettings.key,
        set: {
          value: morningBatchSettingsValue,
          updatedBy: adminId,
          updatedAt: now,
        },
      });

    await db
      .insert(systemSettingHistory)
      .values([
        {
          id: seedUuid('70000001', 1),
          settingKey: 'dispatch.morning_batch',
          previousValue: null,
          newValue: {
            enabled: true,
            cronTime: '08:00',
            weekdays: [0, 1, 2, 3, 4],
            dailyCap: 6,
            loadPenaltyKm: 3,
          },
          changedBy: adminId,
          reason: 'Initial morning dispatch schedule configuration',
          createdAt: new Date(now.getTime() - 20 * DAY_MS),
        },
        {
          id: seedUuid('70000001', 2),
          settingKey: 'dispatch.morning_batch',
          previousValue: {
            enabled: true,
            cronTime: '08:00',
            weekdays: [0, 1, 2, 3, 4],
            dailyCap: 6,
            loadPenaltyKm: 3,
          },
          newValue: morningBatchSettingsValue,
          changedBy: adminId,
          reason: 'Raised daily cap from 6 to 8 tickets per technician for peak demand',
          createdAt: new Date(now.getTime() - 5 * DAY_MS),
        },
      ])
      .onConflictDoNothing();

    // ─── 19. Assignment Batches (3) & Assignment Suggestions (8) ───────────────
    const batchYesterdayId = seedUuid('70000002', 1);
    const batchTodayId = seedUuid('70000002', 2);
    const batchIntradayId = seedUuid('70000002', 3);

    const techSnapshots: Record<string, TechnicianBatchSnapshotDto> = {
      [techMahmoudId]: {
        monthlyCompletedInstalls: 1,
        activeLoadAtRun: 1,
        warehouseId: warehouseIds.cairo,
      },
      [techOmarId]: {
        monthlyCompletedInstalls: 1,
        activeLoadAtRun: 1,
        warehouseId: warehouseIds.cairo,
      },
      [techMostafaId]: {
        monthlyCompletedInstalls: 0,
        activeLoadAtRun: 1,
        warehouseId: warehouseIds.cairo,
      },
      [techYoussefId]: {
        monthlyCompletedInstalls: 1,
        activeLoadAtRun: 1,
        warehouseId: warehouseIds.giza,
      },
      [techKarimId]: {
        monthlyCompletedInstalls: 0,
        activeLoadAtRun: 2,
        warehouseId: warehouseIds.giza,
      },
      [techHossamId]: {
        monthlyCompletedInstalls: 1,
        activeLoadAtRun: 0,
        warehouseId: warehouseIds.alex,
      },
      [techSherifId]: {
        monthlyCompletedInstalls: 0,
        activeLoadAtRun: 1,
        warehouseId: warehouseIds.alex,
      },
    };

    await db
      .insert(assignmentBatches)
      .values([
        {
          id: batchYesterdayId,
          type: 'MORNING',
          status: 'COMPLETED',
          runDate: d1,
          triggeredBy: null,
          technicianSnapshots: techSnapshots,
          unplacedTicketIds: [],
          createdAt: cairoLocalToUtc(d1, 8, 0),
          updatedAt: cairoLocalToUtc(d1, 8, 35),
        },
        {
          id: batchTodayId,
          type: 'MORNING',
          status: 'PARTIAL',
          runDate: today,
          triggeredBy: adminId,
          technicianSnapshots: techSnapshots,
          unplacedTicketIds: [ticketIds[16]],
          createdAt: cairoLocalToUtc(today, 8, 0),
          updatedAt: cairoLocalToUtc(today, 8, 15),
        },
        {
          id: batchIntradayId,
          type: 'INTRADAY',
          status: 'COMPLETED',
          runDate: today,
          triggeredBy: csId,
          technicianSnapshots: techSnapshots,
          unplacedTicketIds: [],
          createdAt: cairoLocalToUtc(today, 9, 10),
          updatedAt: cairoLocalToUtc(today, 9, 20),
        },
      ])
      .onConflictDoNothing();

    const makeScore = (
      rule: string,
      monthlyInstalls: number,
      activeLoad: number,
      distanceKm: number,
      warehouseFallback: boolean,
    ): AssignmentSuggestionScoreDetailsDto => ({
      rule,
      monthlyInstalls,
      activeLoad,
      distanceKm,
      warehouseFallback,
    });

    await db
      .insert(assignmentSuggestions)
      .values([
        // Yesterday MORNING batch: 3 CONFIRMED + 1 REJECTED
        {
          id: seedUuid('70000003', 1),
          batchId: batchYesterdayId,
          ticketId: ticketIds[0],
          suggestedTechnicianId: techMahmoudId,
          confirmedTechnicianId: techMahmoudId,
          status: 'CONFIRMED',
          scoreDetails: makeScore('EQUITY_LOAD_PROXIMITY', 0, 0, 1.54, true),
          decidedBy: csId,
          decidedAt: cairoLocalToUtc(d1, 8, 20),
          createdAt: cairoLocalToUtc(d1, 8, 0),
        },
        {
          id: seedUuid('70000003', 2),
          batchId: batchYesterdayId,
          ticketId: ticketIds[1],
          suggestedTechnicianId: techOmarId,
          confirmedTechnicianId: techOmarId,
          status: 'CONFIRMED',
          scoreDetails: makeScore('EQUITY_LOAD_PROXIMITY', 0, 0, 3.58, true),
          decidedBy: csId,
          decidedAt: cairoLocalToUtc(d1, 8, 22),
          createdAt: cairoLocalToUtc(d1, 8, 0),
        },
        {
          id: seedUuid('70000003', 3),
          batchId: batchYesterdayId,
          ticketId: ticketIds[2],
          suggestedTechnicianId: techYoussefId,
          confirmedTechnicianId: techYoussefId,
          status: 'CONFIRMED',
          scoreDetails: makeScore('EQUITY_LOAD_PROXIMITY', 0, 0, 0.55, true),
          decidedBy: csGizaId,
          decidedAt: cairoLocalToUtc(d1, 8, 25),
          createdAt: cairoLocalToUtc(d1, 8, 0),
        },
        {
          id: seedUuid('70000003', 4),
          batchId: batchYesterdayId,
          ticketId: ticketIds[17],
          suggestedTechnicianId: techMostafaId,
          confirmedTechnicianId: null,
          status: 'REJECTED',
          scoreDetails: makeScore('EQUITY_LOAD_PROXIMITY', 0, 1, 8.82, false),
          overrideReason: 'Customer called to cancel relocation before dispatch',
          decidedBy: csId,
          decidedAt: cairoLocalToUtc(d1, 8, 30),
          createdAt: cairoLocalToUtc(d1, 8, 0),
        },
        // Today MORNING batch: 3 PROPOSED (pending CS confirmation in Morning Assignment UI)
        {
          id: seedUuid('70000003', 5),
          batchId: batchTodayId,
          ticketId: ticketIds[13],
          suggestedTechnicianId: techMostafaId,
          confirmedTechnicianId: null,
          status: 'PROPOSED',
          scoreDetails: makeScore('EQUITY_LOAD_PROXIMITY', 0, 1, 1.54, true),
          decidedBy: null,
          decidedAt: null,
          createdAt: cairoLocalToUtc(today, 8, 0),
        },
        {
          id: seedUuid('70000003', 6),
          batchId: batchTodayId,
          ticketId: ticketIds[14],
          suggestedTechnicianId: techYoussefId,
          confirmedTechnicianId: null,
          status: 'PROPOSED',
          scoreDetails: makeScore('LOAD_PROXIMITY', 1, 1, 0.55, true),
          decidedBy: null,
          decidedAt: null,
          createdAt: cairoLocalToUtc(today, 8, 0),
        },
        {
          id: seedUuid('70000003', 7),
          batchId: batchTodayId,
          ticketId: ticketIds[15],
          suggestedTechnicianId: techMostafaId,
          confirmedTechnicianId: null,
          status: 'PROPOSED',
          scoreDetails: makeScore('LOAD_PROXIMITY', 0, 2, 10.6, false),
          decidedBy: null,
          decidedAt: null,
          createdAt: cairoLocalToUtc(today, 8, 0),
        },
        // Today INTRADAY batch: 1 CONFIRMED urgent ticket
        {
          id: seedUuid('70000003', 8),
          batchId: batchIntradayId,
          ticketId: ticketIds[7],
          suggestedTechnicianId: techOmarId,
          confirmedTechnicianId: techOmarId,
          status: 'CONFIRMED',
          scoreDetails: makeScore('INTRADAY_NEAREST_ELIGIBLE', 1, 1, 1.85, false),
          decidedBy: csId,
          decidedAt: cairoLocalToUtc(today, 9, 20),
          createdAt: cairoLocalToUtc(today, 9, 10),
        },
      ])
      .onConflictDoNothing();

    // ─── 20. Technician Locations (7: 6 online + 1 stale/offline) ──────────────
    const liveLocations = [
      {
        technicianId: techMahmoudId,
        lat: 30.0324,
        lng: 31.4628,
        accuracyM: 6.5,
        activeTicketId: ticketIds[6],
        updatedAt: new Date(now.getTime() - 25_000),
      },
      {
        technicianId: techOmarId,
        lat: 30.0845,
        lng: 31.3292,
        accuracyM: 8.2,
        activeTicketId: ticketIds[7],
        updatedAt: new Date(now.getTime() - 40_000),
      },
      {
        technicianId: techYoussefId,
        lat: 30.0412,
        lng: 31.2094,
        accuracyM: 5.4,
        activeTicketId: ticketIds[8],
        updatedAt: new Date(now.getTime() - 30_000),
      },
      {
        technicianId: techKarimId,
        lat: 30.0461,
        lng: 30.9968,
        accuracyM: 9.0,
        activeTicketId: ticketIds[9],
        updatedAt: new Date(now.getTime() - 55_000),
      },
      {
        technicianId: techMostafaId,
        lat: 30.0085,
        lng: 31.2784,
        accuracyM: 7.1,
        activeTicketId: null,
        updatedAt: new Date(now.getTime() - 60_000),
      },
      {
        technicianId: techHossamId,
        lat: 31.2136,
        lng: 29.9442,
        accuracyM: 4.8,
        activeTicketId: null,
        updatedAt: new Date(now.getTime() - 35_000),
      },
      // Stale (>180s) so Live Map displays an Offline technician indicator too
      {
        technicianId: techSherifId,
        lat: 31.2248,
        lng: 29.9531,
        accuracyM: 12.0,
        activeTicketId: null,
        updatedAt: new Date(now.getTime() - 15 * MINUTE_MS),
      },
    ];

    for (const loc of liveLocations) {
      await db
        .insert(technicianLocations)
        .values(loc)
        .onConflictDoUpdate({
          target: technicianLocations.technicianId,
          set: {
            lat: loc.lat,
            lng: loc.lng,
            accuracyM: loc.accuracyM,
            activeTicketId: loc.activeTicketId,
            updatedAt: loc.updatedAt,
          },
        });
    }

    // ─── 21. Ticket Routes (GPS breadcrumbs for active & completed tickets) ───
    const routeSpecs = [
      {
        techId: techMahmoudId,
        ticketId: ticketIds[6],
        fromLat: 30.0561,
        fromLng: 31.3301,
        toLat: 30.0254,
        toLng: 31.4913,
        steps: 7,
      },
      {
        techId: techOmarId,
        ticketId: ticketIds[7],
        fromLat: 30.0561,
        fromLng: 31.3301,
        toLat: 30.0882,
        toLng: 31.3264,
        steps: 6,
      },
      {
        techId: techYoussefId,
        ticketId: ticketIds[8],
        fromLat: 30.0609,
        fromLng: 31.2001,
        toLat: 30.0385,
        toLng: 31.2116,
        steps: 6,
      },
      {
        techId: techKarimId,
        ticketId: ticketIds[9],
        fromLat: 30.0609,
        fromLng: 31.2001,
        toLat: 30.0445,
        toLng: 30.9855,
        steps: 7,
      },
      {
        techId: techMahmoudId,
        ticketId: ticketIds[0],
        fromLat: 30.0561,
        fromLng: 31.3301,
        toLat: 30.0628,
        toLng: 31.3442,
        steps: 6,
      },
    ];

    const routeRows = [];
    let routeSeq = 1;
    for (const spec of routeSpecs) {
      for (let i = 0; i < spec.steps; i++) {
        const t = i / (spec.steps - 1);
        routeRows.push({
          id: seedUuid('80000001', routeSeq++),
          technicianId: spec.techId,
          ticketId: spec.ticketId,
          lat: Number((spec.fromLat + (spec.toLat - spec.fromLat) * t).toFixed(6)),
          lng: Number((spec.fromLng + (spec.toLng - spec.fromLng) * t).toFixed(6)),
          recordedAt: new Date(now.getTime() - (spec.steps - i) * 6 * MINUTE_MS),
        });
      }
    }
    await db.insert(ticketRoutes).values(routeRows).onConflictDoNothing();

    // ─── 22. Device Tokens (7 active Android FCM tokens) ──────────────────────
    const techList = [
      techMahmoudId,
      techOmarId,
      techYoussefId,
      techKarimId,
      techMostafaId,
      techHossamId,
      techSherifId,
    ];
    await db
      .insert(deviceTokens)
      .values(
        techList.map((userId, idx) => ({
          id: seedUuid('90000001', idx + 1),
          userId,
          deviceId: `android-demo-device-${idx + 1}`,
          token: `demo_fcm_token_alfahd_tech_${idx + 1}`,
          platform: 'ANDROID' as const,
          isActive: true,
          lastSeenAt: now,
          updatedAt: now,
        })),
      )
      .onConflictDoNothing();

    console.log('✅ Comprehensive demo seeding completed successfully:');
    console.log(`   - Warehouses: ${warehouseSeed.length}`);
    console.log(`   - Users / Employees: ${userDefinitions.length} (password: password123)`);
    console.log('   - Employee Status History: 3');
    console.log(`   - Attendance Records: ${attendanceRows.length}`);
    console.log(`   - Products: ${productSeed.length}`);
    console.log(`   - Warehouse Inventory Balances: ${inventoryMatrix.length}`);
    console.log('   - Stock Movements: 12');
    console.log(`   - Customers: ${customerSeed.length}`);
    console.log(`   - Routers: ${routerSeed.length}`);
    console.log('   - Router Assignments: 16 | Condition History: 4 | Status History: 11');
    console.log(`   - IP Addresses: ${ipSeed.length} | IP History: ${ipHistoryRows.length}`);
    console.log(
      `   - Tickets: ${ticketSeed.length} | Status History: ${statusHistoryRows.length} | Photos: 4`,
    );
    console.log('   - System Settings: 1 | Setting History: 2');
    console.log('   - Assignment Batches: 3 | Assignment Suggestions: 8');
    console.log(
      `   - Live Locations: ${liveLocations.length} | Route Points: ${routeRows.length} | Device Tokens: ${techList.length}`,
    );
  } catch (error) {
    console.error('❌ Error during seeding:', error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

await seed();
