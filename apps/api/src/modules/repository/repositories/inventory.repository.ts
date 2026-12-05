import { Inject, Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { alias } from 'drizzle-orm/pg-core';
import { eq, and, desc, count, sql, type SQL } from 'drizzle-orm';
import * as schema from '../../../database/schema/index.js';
import {
  warehouseInventory,
  type WarehouseInventory,
  type NewWarehouseInventory,
  type StockMovement,
  type NewStockMovement,
} from '../../../database/schema/index.js';
import { DRIZZLE } from '../../../database/database.module.js';
import { BaseRepository } from './base.repository.js';

export const insufficientStockMessage = (available: number, requested: number): string =>
  `Insufficient stock in warehouse: available ${available}, requested ${requested}`;

export interface QueryInventoryParams {
  warehouseId?: string;
  productId?: string;
  limit: number;
  offset: number;
}

export interface QueryStockMovementsParams {
  warehouseId?: string;
  productId?: string;
  movementType?: (typeof schema.stockMovementTypeEnum.enumValues)[number];
  technicianId?: string;
  limit: number;
  offset: number;
}

export interface InventoryItemWithDetails extends WarehouseInventory {
  product: {
    id: string;
    name: string;
    sku: string;
    model: string;
    category: string;
    lowStockThreshold: number;
    isSerialized: boolean;
  };
  warehouse: {
    id: string;
    name: string;
  };
}

export interface StockMovementWithDetails extends StockMovement {
  responsibleUserName: string | null;
  technicianName: string | null;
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

function normalizeOptionalName(name: string | null | undefined): string | null {
  return name?.trim() || null;
}

@Injectable()
export class InventoryRepository extends BaseRepository<
  WarehouseInventory,
  NewWarehouseInventory,
  typeof warehouseInventory,
  typeof schema
> {
  constructor(@Inject(DRIZZLE) protected override readonly db: NodePgDatabase<typeof schema>) {
    super(db, warehouseInventory);
  }

  private getClient(tx?: NodePgDatabase<typeof schema>): NodePgDatabase<typeof schema> {
    return tx ?? this.db;
  }

  async getStock(
    warehouseId: string,
    productId: string,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<WarehouseInventory | undefined> {
    const client = this.getClient(tx);
    const [record] = await client
      .select()
      .from(schema.warehouseInventory)
      .where(
        and(
          eq(schema.warehouseInventory.warehouseId, warehouseId),
          eq(schema.warehouseInventory.productId, productId),
        ),
      )
      .limit(1);

    return record;
  }

  async getStockForUpdate(
    warehouseId: string,
    productId: string,
    tx: NodePgDatabase<typeof schema>,
  ): Promise<WarehouseInventory | undefined> {
    const [record] = await tx
      .select()
      .from(schema.warehouseInventory)
      .where(
        and(
          eq(schema.warehouseInventory.warehouseId, warehouseId),
          eq(schema.warehouseInventory.productId, productId),
        ),
      )
      .limit(1)
      .for('update');

    return record;
  }

  async findManyInventory(
    params: QueryInventoryParams,
  ): Promise<{ items: InventoryItemWithDetails[]; total: number }> {
    const conditions: (SQL | undefined)[] = [];
    if (params.warehouseId) {
      conditions.push(eq(schema.warehouseInventory.warehouseId, params.warehouseId));
    }
    if (params.productId) {
      conditions.push(eq(schema.warehouseInventory.productId, params.productId));
    }

    const whereClause = conditions.length ? and(...conditions) : undefined;

    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select({
          inventory: schema.warehouseInventory,
          product: {
            id: schema.products.id,
            name: schema.products.name,
            sku: schema.products.sku,
            model: schema.products.model,
            category: schema.products.category,
            lowStockThreshold: schema.products.lowStockThreshold,
            isSerialized: schema.products.isSerialized,
          },
          warehouse: {
            id: schema.warehouses.id,
            name: schema.warehouses.name,
          },
        })
        .from(schema.warehouseInventory)
        .innerJoin(schema.products, eq(schema.warehouseInventory.productId, schema.products.id))
        .innerJoin(
          schema.warehouses,
          eq(schema.warehouseInventory.warehouseId, schema.warehouses.id),
        )
        .where(whereClause)
        .limit(params.limit)
        .offset(params.offset),
      this.db.select({ total: count() }).from(schema.warehouseInventory).where(whereClause),
    ]);

    const items: InventoryItemWithDetails[] = rows.map((r) => ({
      ...r.inventory,
      product: r.product,
      warehouse: r.warehouse,
    }));

    return { items, total: Number(total) };
  }

  async recordMovementInTransaction(
    movement: NewStockMovement,
    newQuantity: number,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<{ inventory: WarehouseInventory; movement: StockMovement }> {
    const run = async (client: NodePgDatabase<typeof schema>) => {
      // Lock warehouse row to serialize with deactivation and validate active status
      const [wh] = await client
        .select({ id: schema.warehouses.id, isActive: schema.warehouses.isActive })
        .from(schema.warehouses)
        .where(eq(schema.warehouses.id, movement.warehouseId))
        .for('update')
        .limit(1);

      if (!wh) {
        throw new NotFoundException(`Warehouse with ID "${movement.warehouseId}" was not found`);
      }
      if (!wh.isActive) {
        throw new BadRequestException(
          'Cannot perform inventory operations on a deactivated warehouse',
        );
      }

      const [inventory] = await client
        .insert(schema.warehouseInventory)
        .values({
          warehouseId: movement.warehouseId,
          productId: movement.productId,
          quantity: newQuantity,
        })
        .onConflictDoUpdate({
          target: [schema.warehouseInventory.warehouseId, schema.warehouseInventory.productId],
          set: {
            quantity: newQuantity,
            updatedAt: new Date(),
          },
        })
        .returning();

      const [createdMovement] = await client
        .insert(schema.stockMovements)
        .values(movement)
        .returning();

      return { inventory, movement: createdMovement };
    };

    if (tx) {
      return run(tx);
    }
    return this.db.transaction(run);
  }

  async recordMovementWithDelta(
    movement: NewStockMovement,
    delta: number,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<{ inventory: WarehouseInventory | null; movement: StockMovement }> {
    const run = async (client: NodePgDatabase<typeof schema>) => {
      // Lock warehouse row to serialize with deactivation and validate active status
      const [wh] = await client
        .select({ id: schema.warehouses.id, isActive: schema.warehouses.isActive })
        .from(schema.warehouses)
        .where(eq(schema.warehouses.id, movement.warehouseId))
        .for('update')
        .limit(1);

      if (!wh) {
        throw new NotFoundException(`Warehouse with ID "${movement.warehouseId}" was not found`);
      }
      if (!wh.isActive) {
        throw new BadRequestException(
          'Cannot perform inventory operations on a deactivated warehouse',
        );
      }

      let inventory: WarehouseInventory | null;

      if (delta < 0) {
        // Outbound movement: lock inventory row and strictly enforce sufficient stock
        const [existing] = await client
          .select()
          .from(schema.warehouseInventory)
          .where(
            and(
              eq(schema.warehouseInventory.warehouseId, movement.warehouseId),
              eq(schema.warehouseInventory.productId, movement.productId),
            ),
          )
          .for('update')
          .limit(1);

        const currentQty = existing?.quantity ?? 0;
        if (!existing || currentQty + delta < 0) {
          throw new BadRequestException(insufficientStockMessage(currentQty, Math.abs(delta)));
        }

        const [updated] = await client
          .update(schema.warehouseInventory)
          .set({
            quantity: sql`${schema.warehouseInventory.quantity} + ${delta}`,
            updatedAt: new Date(),
          })
          .where(eq(schema.warehouseInventory.id, existing.id))
          .returning();

        inventory = updated;
      } else if (delta > 0) {
        // Inbound movement: atomic upsert with relative delta
        const [upserted] = await client
          .insert(schema.warehouseInventory)
          .values({
            warehouseId: movement.warehouseId,
            productId: movement.productId,
            quantity: delta,
          })
          .onConflictDoUpdate({
            target: [schema.warehouseInventory.warehouseId, schema.warehouseInventory.productId],
            set: {
              quantity: sql`${schema.warehouseInventory.quantity} + ${delta}`,
              updatedAt: new Date(),
            },
          })
          .returning();

        inventory = upserted;
      } else {
        // Delta 0: keep current inventory
        const [existing] = await client
          .select()
          .from(schema.warehouseInventory)
          .where(
            and(
              eq(schema.warehouseInventory.warehouseId, movement.warehouseId),
              eq(schema.warehouseInventory.productId, movement.productId),
            ),
          )
          .limit(1);

        inventory = existing ?? null;
      }

      const [createdMovement] = await client
        .insert(schema.stockMovements)
        .values(movement)
        .returning();

      return { inventory, movement: createdMovement };
    };

    if (tx) {
      return run(tx);
    }
    return this.db.transaction(run);
  }

  async executeTransferInTransaction(
    fromWarehouseId: string,
    toWarehouseId: string,
    productId: string,
    transferQty: number,
    sourceNewQty: number,
    destNewQty: number,
    movementOut: NewStockMovement,
    movementIn: NewStockMovement,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<{ sourceInventory: WarehouseInventory; destInventory: WarehouseInventory }> {
    const run = async (client: NodePgDatabase<typeof schema>) => {
      // Lock both warehouses in deterministic sorted order
      const sortedWhIds = [fromWarehouseId, toWarehouseId].sort();
      for (const whId of sortedWhIds) {
        const [wh] = await client
          .select({ id: schema.warehouses.id, isActive: schema.warehouses.isActive })
          .from(schema.warehouses)
          .where(eq(schema.warehouses.id, whId))
          .for('update')
          .limit(1);

        if (!wh) {
          throw new NotFoundException(`Warehouse with ID "${whId}" was not found`);
        }
        if (!wh.isActive) {
          throw new BadRequestException(
            'Cannot perform inventory operations on a deactivated warehouse',
          );
        }
      }

      const [sourceInventory] = await client
        .update(schema.warehouseInventory)
        .set({ quantity: sourceNewQty, updatedAt: new Date() })
        .where(
          and(
            eq(schema.warehouseInventory.warehouseId, fromWarehouseId),
            eq(schema.warehouseInventory.productId, productId),
          ),
        )
        .returning();

      const [destInventory] = await client
        .insert(schema.warehouseInventory)
        .values({
          warehouseId: toWarehouseId,
          productId,
          quantity: destNewQty,
        })
        .onConflictDoUpdate({
          target: [schema.warehouseInventory.warehouseId, schema.warehouseInventory.productId],
          set: {
            quantity: destNewQty,
            updatedAt: new Date(),
          },
        })
        .returning();

      await client.insert(schema.stockMovements).values([movementOut, movementIn]);

      return { sourceInventory, destInventory };
    };

    if (tx) {
      return run(tx);
    }
    return this.db.transaction(run);
  }

  private mapMovementRow(row: {
    movement: StockMovement;
    responsibleUserName: string | null;
    technicianName: string | null;
    product: { id: string; name: string; sku: string } | null;
    warehouse: { id: string; name: string } | null;
  }): StockMovementWithDetails {
    return {
      ...row.movement,
      responsibleUserName: normalizeOptionalName(row.responsibleUserName),
      technicianName: normalizeOptionalName(row.technicianName),
      ...(row.product ? { product: row.product } : {}),
      ...(row.warehouse ? { warehouse: row.warehouse } : {}),
    };
  }

  private buildMovementSelectQuery() {
    const responsibleUser = alias(schema.users, 'responsible_user');
    const technicianUser = alias(schema.users, 'technician_user');

    return this.db
      .select({
        movement: schema.stockMovements,
        responsibleUserName: responsibleUser.name,
        technicianName: technicianUser.name,
        product: {
          id: schema.products.id,
          name: schema.products.name,
          sku: schema.products.sku,
        },
        warehouse: {
          id: schema.warehouses.id,
          name: schema.warehouses.name,
        },
      })
      .from(schema.stockMovements)
      .leftJoin(responsibleUser, eq(schema.stockMovements.responsibleUserId, responsibleUser.id))
      .leftJoin(technicianUser, eq(schema.stockMovements.technicianId, technicianUser.id))
      .leftJoin(schema.products, eq(schema.stockMovements.productId, schema.products.id))
      .leftJoin(schema.warehouses, eq(schema.stockMovements.warehouseId, schema.warehouses.id));
  }

  async findManyMovements(
    params: QueryStockMovementsParams,
  ): Promise<{ items: StockMovementWithDetails[]; total: number }> {
    const conditions: (SQL | undefined)[] = [];
    if (params.warehouseId) {
      conditions.push(eq(schema.stockMovements.warehouseId, params.warehouseId));
    }
    if (params.productId) {
      conditions.push(eq(schema.stockMovements.productId, params.productId));
    }
    if (params.movementType) {
      conditions.push(eq(schema.stockMovements.movementType, params.movementType));
    }
    if (params.technicianId) {
      conditions.push(eq(schema.stockMovements.technicianId, params.technicianId));
    }

    const whereClause = conditions.length ? and(...conditions) : undefined;

    const [rows, [{ total }]] = await Promise.all([
      this.buildMovementSelectQuery()
        .where(whereClause)
        .orderBy(desc(schema.stockMovements.createdAt))
        .limit(params.limit)
        .offset(params.offset),
      this.db.select({ total: count() }).from(schema.stockMovements).where(whereClause),
    ]);

    return {
      items: rows.map((row) => this.mapMovementRow(row)),
      total: Number(total),
    };
  }

  async findMovementById(id: string): Promise<StockMovementWithDetails | undefined> {
    const [row] = await this.buildMovementSelectQuery()
      .where(eq(schema.stockMovements.id, id))
      .limit(1);

    return row ? this.mapMovementRow(row) : undefined;
  }
}
