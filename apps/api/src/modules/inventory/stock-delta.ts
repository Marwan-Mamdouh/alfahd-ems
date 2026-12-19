import { BadRequestException, NotFoundException } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import type { DbOrTx } from '../../database/database.module.js';
import * as schema from '../../database/schema/index.js';
import type {
  NewStockMovement,
  StockMovement,
  WarehouseInventory,
} from '../../database/schema/index.js';

export const insufficientStockMessage = (available: number, requested: number): string =>
  `Insufficient stock in warehouse: available ${available}, requested ${requested}`;

/**
 * Locks a warehouse row `FOR UPDATE` to serialize stock mutations with
 * warehouse deactivation, and verifies it exists and is active.
 */
export async function lockActiveWarehouse(
  warehouseId: string,
  tx: DbOrTx,
): Promise<{ id: string; isActive: boolean }> {
  const [wh] = await tx
    .select({ id: schema.warehouses.id, isActive: schema.warehouses.isActive })
    .from(schema.warehouses)
    .where(eq(schema.warehouses.id, warehouseId))
    .for('update')
    .limit(1);

  if (!wh) {
    throw new NotFoundException(`Warehouse with ID "${warehouseId}" was not found`);
  }
  if (!wh.isActive) {
    throw new BadRequestException('Cannot perform inventory operations on a deactivated warehouse');
  }

  return wh;
}

/**
 * Applies an atomic stock delta and inserts the corresponding stock movement.
 * Caller MUST already hold a `FOR UPDATE` lock on `movement.warehouseId`
 * (e.g. via `lockActiveWarehouse`, or sorted locks in `transferStock`).
 */
export async function applyStockDeltaLocked(
  movement: NewStockMovement,
  delta: number,
  tx: DbOrTx,
  options?: { ensureRowOnZero?: boolean },
): Promise<{ inventory: WarehouseInventory | null; movement: StockMovement }> {
  let inventory: WarehouseInventory | null;

  if (delta < 0) {
    // Outbound/debit movement: lock inventory row and strictly enforce sufficient stock
    const [existing] = await tx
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

    const [updated] = await tx
      .update(schema.warehouseInventory)
      .set({
        quantity: sql`${schema.warehouseInventory.quantity} + ${delta}`,
        updatedAt: new Date(),
      })
      .where(eq(schema.warehouseInventory.id, existing.id))
      .returning();

    inventory = updated;
  } else if (delta > 0) {
    // Inbound/credit movement: atomic upsert with relative SQL delta
    const [upserted] = await tx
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
  } else if (options?.ensureRowOnZero) {
    // Delta 0 with ensureRowOnZero: upsert a 0-quantity row (or keep existing)
    const [upserted] = await tx
      .insert(schema.warehouseInventory)
      .values({
        warehouseId: movement.warehouseId,
        productId: movement.productId,
        quantity: 0,
      })
      .onConflictDoUpdate({
        target: [schema.warehouseInventory.warehouseId, schema.warehouseInventory.productId],
        set: { updatedAt: new Date() },
      })
      .returning();

    inventory = upserted;
  } else {
    // Delta 0: keep current inventory row without creating a new one
    const [existing] = await tx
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

  const [createdMovement] = await tx.insert(schema.stockMovements).values(movement).returning();

  return { inventory, movement: createdMovement };
}

/**
 * Canonical transactional stock-delta seam: locks the warehouse `FOR UPDATE`,
 * applies the atomic relative delta with non-negative enforcement, and records
 * the stock movement inside the caller's transaction.
 */
export async function applyStockDelta(
  movement: NewStockMovement,
  delta: number,
  tx: DbOrTx,
): Promise<{ inventory: WarehouseInventory | null; movement: StockMovement }> {
  await lockActiveWarehouse(movement.warehouseId, tx);
  return applyStockDeltaLocked(movement, delta, tx);
}
