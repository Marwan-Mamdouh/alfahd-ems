import { Injectable, Inject, ConflictException, NotFoundException } from '@nestjs/common';
import { and, count, eq, ilike, isNull, or, sum, type SQL } from 'drizzle-orm';
import { DRIZZLE, type Db, type DbOrTx } from '../../database/database.module.js';
import {
  routerAssignments,
  routers,
  users,
  warehouseInventory,
  warehouses,
} from '../../database/schema/index.js';
import { UsersService } from '../../users/users.service.js';
import type { UpdateWarehouseInput, Warehouse } from './warehouse.types.js';
import type { CreateWarehouseDto, UpdateWarehouseDto, QueryWarehousesDto } from './dto/index.js';

type WarehouseRow = typeof warehouses.$inferSelect;
type NewWarehouseRow = typeof warehouses.$inferInsert;

function toWarehouse(row: WarehouseRow): Warehouse {
  return {
    id: row.id,
    name: row.name,
    address: row.address ?? '',
    latitude: row.gpsLat ?? 0,
    longitude: row.gpsLng ?? 0,
    geofenceRadiusMeters: row.geofenceRadiusMeters,
    managerId: row.managerId,
    isActive: row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

@Injectable()
export class WarehousesService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly usersService: UsersService,
  ) {}

  private async findByName(name: string, dbOrTx: DbOrTx): Promise<Warehouse | undefined> {
    const [row] = await dbOrTx
      .select()
      .from(warehouses)
      .where(eq(warehouses.name, name.trim()))
      .limit(1);

    return row ? toWarehouse(row) : undefined;
  }

  private async findByIdForUpdate(id: string, tx: DbOrTx): Promise<Warehouse | null> {
    const [row] = await tx
      .select()
      .from(warehouses)
      .where(eq(warehouses.id, id))
      .for('update')
      .limit(1);

    return row ? toWarehouse(row) : null;
  }

  private async countActiveInventory(warehouseId: string, tx: DbOrTx): Promise<number> {
    const [result] = await tx
      .select({ total: sum(warehouseInventory.quantity).mapWith(Number) })
      .from(warehouseInventory)
      .where(eq(warehouseInventory.warehouseId, warehouseId));

    return result?.total ?? 0;
  }

  private async countAssignedStaff(warehouseId: string, tx: DbOrTx): Promise<number> {
    const [{ total }] = await tx
      .select({ total: count() })
      .from(users)
      .where(eq(users.assignedWarehouseId, warehouseId));

    return Number(total);
  }

  private async countPhysicallyLocatedRouters(warehouseId: string, tx: DbOrTx): Promise<number> {
    const [{ total }] = await tx
      .select({ total: count() })
      .from(routers)
      .where(eq(routers.warehouseId, warehouseId));

    return Number(total);
  }

  private async countActiveCustodyRouters(warehouseId: string, tx: DbOrTx): Promise<number> {
    const [{ total }] = await tx
      .select({ total: count() })
      .from(routerAssignments)
      .where(
        and(eq(routerAssignments.warehouseId, warehouseId), isNull(routerAssignments.releasedAt)),
      );

    return Number(total);
  }

  private async assertCanDeactivateWarehouse(warehouseId: string, tx: DbOrTx): Promise<void> {
    const activeInventory = await this.countActiveInventory(warehouseId, tx);
    if (activeInventory > 0) {
      throw new ConflictException(
        `Cannot delete warehouse holding active inventory (${activeInventory} units in stock)`,
      );
    }

    const assignedStaff = await this.countAssignedStaff(warehouseId, tx);
    if (assignedStaff > 0) {
      throw new ConflictException(
        `Cannot delete warehouse with ${assignedStaff} assigned employee(s). Reassign staff first.`,
      );
    }

    const physicallyLocatedRouters = await this.countPhysicallyLocatedRouters(warehouseId, tx);
    if (physicallyLocatedRouters > 0) {
      throw new ConflictException(
        `Cannot deactivate warehouse with ${physicallyLocatedRouters} physically located router(s). Relocate routers first.`,
      );
    }

    const activeCustodyRouters = await this.countActiveCustodyRouters(warehouseId, tx);
    if (activeCustodyRouters > 0) {
      throw new ConflictException(
        `Cannot deactivate warehouse with ${activeCustodyRouters} active router custody assignment(s). Release custody first.`,
      );
    }
  }

  async createWarehouse(dto: CreateWarehouseDto): Promise<Warehouse> {
    const trimmedName = dto.name.trim();

    return this.db.transaction(async (tx) => {
      const existing = await this.findByName(trimmedName, tx);
      if (existing) {
        throw new ConflictException(`Warehouse with name "${trimmedName}" already exists`);
      }

      if (typeof dto.managerId === 'string') {
        await this.usersService.ensureActiveWarehouseManager(dto.managerId, tx);
      }

      const [row] = await tx
        .insert(warehouses)
        .values({
          name: trimmedName,
          address: dto.address.trim(),
          gpsLat: dto.latitude,
          gpsLng: dto.longitude,
          geofenceRadiusMeters: dto.geofenceRadiusMeters ?? 150,
          managerId: dto.managerId ?? null,
        })
        .returning();

      return toWarehouse(row);
    });
  }

  async findAll(query: QueryWarehousesDto): Promise<{ items: Warehouse[]; total: number }> {
    const whereConditions: (SQL | undefined)[] = [];

    if (query.search) {
      whereConditions.push(
        or(
          ilike(warehouses.name, `%${query.search}%`),
          ilike(warehouses.address, `%${query.search}%`),
        ),
      );
    }

    const whereClause = whereConditions.length ? and(...whereConditions) : undefined;

    const [rows, [{ total }]] = await Promise.all([
      this.db.select().from(warehouses).where(whereClause).limit(query.limit).offset(query.offset),
      this.db.select({ total: count() }).from(warehouses).where(whereClause),
    ]);

    return { items: rows.map(toWarehouse), total: Number(total) };
  }

  async findById(id: string): Promise<Warehouse> {
    const [row] = await this.db.select().from(warehouses).where(eq(warehouses.id, id)).limit(1);

    if (!row) {
      throw new NotFoundException(`Warehouse with ID "${id}" was not found`);
    }

    return toWarehouse(row);
  }

  async update(id: string, dto: UpdateWarehouseDto): Promise<Warehouse> {
    return this.db.transaction(async (tx) => {
      const existing = await this.findByIdForUpdate(id, tx);
      if (!existing) {
        throw new NotFoundException(`Warehouse with ID "${id}" was not found`);
      }

      const updates: UpdateWarehouseInput = {};

      if (dto.name !== undefined) {
        const trimmedName = dto.name.trim();
        if (trimmedName !== existing.name) {
          const nameConflict = await this.findByName(trimmedName, tx);
          if (nameConflict && nameConflict.id !== id) {
            throw new ConflictException(`Warehouse name "${trimmedName}" is already taken`);
          }
          updates.name = trimmedName;
        }
      }

      if (dto.address !== undefined) updates.address = dto.address.trim();
      if (dto.latitude !== undefined) updates.latitude = dto.latitude;
      if (dto.longitude !== undefined) updates.longitude = dto.longitude;
      if (dto.geofenceRadiusMeters !== undefined) {
        updates.geofenceRadiusMeters = dto.geofenceRadiusMeters;
      }

      const isUnchangedManager =
        dto.managerId === null
          ? existing.managerId === null
          : existing.managerId !== null &&
            dto.managerId !== undefined &&
            dto.managerId.toLowerCase() === existing.managerId.toLowerCase();

      if (dto.managerId !== undefined && !isUnchangedManager) {
        if (dto.managerId !== null) {
          await this.usersService.ensureActiveWarehouseManager(dto.managerId, tx);
        }
        updates.managerId = dto.managerId;
      }

      if (Object.keys(updates).length === 0) {
        return existing;
      }

      const values: Partial<NewWarehouseRow> = { updatedAt: new Date() };
      if (updates.name !== undefined) values.name = updates.name;
      if (updates.address !== undefined) values.address = updates.address;
      if (updates.latitude !== undefined) values.gpsLat = updates.latitude;
      if (updates.longitude !== undefined) values.gpsLng = updates.longitude;
      if (updates.geofenceRadiusMeters !== undefined) {
        values.geofenceRadiusMeters = updates.geofenceRadiusMeters;
      }
      if (updates.managerId !== undefined) values.managerId = updates.managerId;

      const [updated] = await tx
        .update(warehouses)
        .set(values)
        .where(eq(warehouses.id, id))
        .returning();

      if (!updated) {
        throw new NotFoundException(`Warehouse with ID "${id}" was not found`);
      }

      return toWarehouse(updated);
    });
  }

  async remove(id: string): Promise<void> {
    return this.db.transaction(async (tx) => {
      const existing = await this.findByIdForUpdate(id, tx);
      if (!existing) {
        throw new NotFoundException(`Warehouse with ID "${id}" was not found`);
      }

      await this.assertCanDeactivateWarehouse(id, tx);

      await tx
        .update(warehouses)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(warehouses.id, id));
    });
  }
}
