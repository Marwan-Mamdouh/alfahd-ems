import { Inject, Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { alias } from 'drizzle-orm/pg-core';
import { and, count, desc, eq, type SQL } from 'drizzle-orm';
import { DRIZZLE, type Db, type DbOrTx } from '../../database/database.module.js';
import * as schema from '../../database/schema/index.js';
import type {
  WarehouseInventory,
  StockMovement,
  NewStockMovement,
  Product,
} from '../../database/schema/index.js';
import { UsersService } from '../../users/users.service.js';
import {
  applyStockDelta as applyStockDeltaTx,
  applyStockDeltaLocked,
  lockActiveWarehouse,
} from './stock-delta.js';
import type {
  InboundStockDto,
  OutboundStockDto,
  ReturnStockDto,
  TransferStockDto,
  AdjustStockDto,
  QueryInventoryDto,
  QueryStockMovementsDto,
} from './dto/index.js';
import type {
  InventoryItemWithDetails,
  StockMovementWithDetails,
} from '../repository/repositories/inventory.repository.js';

const DEFAULT_SYSTEM_USER_ID = '00000000-0000-0000-0000-000000000000';

function normalizeOptionalName(name: string | null | undefined): string | null {
  return name?.trim() || null;
}

@Injectable()
export class InventoryService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly usersService: UsersService,
  ) {}

  private async ensureProductExists(productId: string, tx: DbOrTx): Promise<Product> {
    // NO KEY UPDATE serializes classification writers without conflicting with
    // foreign-key key-share locks taken by router and inventory writes.
    const [product] = await tx
      .select()
      .from(schema.products)
      .where(eq(schema.products.id, productId))
      .for('no key update')
      .limit(1);

    if (!product) {
      throw new NotFoundException(`Product with ID "${productId}" was not found`);
    }
    return product;
  }

  private assertNonSerializedProduct(product: Product): void {
    if (product.isSerialized) {
      throw new BadRequestException(
        `Product "${product.name}" (${product.sku}) is a serialized SKU. Generic quantity-only inventory operations are prohibited for serialized items; manage stock via RoutersModule.`,
      );
    }
  }

  private assertActiveProduct(product: Product): void {
    if (!product.isActive) {
      throw new BadRequestException(
        `Cannot perform stock-creating inventory operations on deactivated product "${product.name}" (${product.sku})`,
      );
    }
  }

  /**
   * Canonical transactional stock-delta seam for Inventory and serialized
   * Router asset mutations.
   */
  async applyStockDelta(
    movement: NewStockMovement,
    delta: number,
    tx: DbOrTx,
  ): Promise<{ inventory: WarehouseInventory | null; movement: StockMovement }> {
    return applyStockDeltaTx(movement, delta, tx);
  }

  async receiveInbound(
    dto: InboundStockDto,
  ): Promise<{ inventory: WarehouseInventory; movement: StockMovement }> {
    return this.db.transaction(async (tx) => {
      const product = await this.ensureProductExists(dto.productId, tx);
      this.assertNonSerializedProduct(product);
      this.assertActiveProduct(product);
      await lockActiveWarehouse(dto.warehouseId, tx);

      const movement: NewStockMovement = {
        warehouseId: dto.warehouseId,
        productId: dto.productId,
        movementType: 'INBOUND_SUPPLIER',
        quantity: dto.quantity,
        supplierName: dto.supplierName.trim(),
        responsibleUserId: dto.responsibleUserId ?? DEFAULT_SYSTEM_USER_ID,
        notes: dto.notes ? dto.notes.trim() : null,
      };

      const result = await applyStockDeltaLocked(movement, dto.quantity, tx);
      return { inventory: result.inventory!, movement: result.movement };
    });
  }

  async issueOutbound(
    dto: OutboundStockDto,
  ): Promise<{ inventory: WarehouseInventory; movement: StockMovement }> {
    return this.db.transaction(async (tx) => {
      const product = await this.ensureProductExists(dto.productId, tx);
      this.assertNonSerializedProduct(product);
      await lockActiveWarehouse(dto.warehouseId, tx);
      await this.usersService.ensureActiveTechnician(dto.technicianId, tx, 'issue or return stock');

      const movement: NewStockMovement = {
        warehouseId: dto.warehouseId,
        productId: dto.productId,
        movementType: 'OUTBOUND_TECHNICIAN',
        quantity: dto.quantity,
        technicianId: dto.technicianId,
        responsibleUserId: dto.responsibleUserId ?? DEFAULT_SYSTEM_USER_ID,
        notes: dto.notes ? dto.notes.trim() : null,
      };

      const result = await applyStockDeltaLocked(movement, -dto.quantity, tx);
      return { inventory: result.inventory!, movement: result.movement };
    });
  }

  async receiveReturn(
    dto: ReturnStockDto,
  ): Promise<{ inventory: WarehouseInventory; movement: StockMovement }> {
    return this.db.transaction(async (tx) => {
      const product = await this.ensureProductExists(dto.productId, tx);
      this.assertNonSerializedProduct(product);
      this.assertActiveProduct(product);
      await lockActiveWarehouse(dto.warehouseId, tx);
      await this.usersService.ensureActiveTechnician(dto.technicianId, tx, 'issue or return stock');

      const movement: NewStockMovement = {
        warehouseId: dto.warehouseId,
        productId: dto.productId,
        movementType: 'RETURN_TECHNICIAN',
        quantity: dto.quantity,
        technicianId: dto.technicianId,
        responsibleUserId: dto.responsibleUserId ?? DEFAULT_SYSTEM_USER_ID,
        notes: dto.notes ? dto.notes.trim() : null,
      };

      const result = await applyStockDeltaLocked(movement, dto.quantity, tx);
      return { inventory: result.inventory!, movement: result.movement };
    });
  }

  async transferStock(
    dto: TransferStockDto,
  ): Promise<{ sourceInventory: WarehouseInventory; destInventory: WarehouseInventory }> {
    if (dto.fromWarehouseId === dto.toWarehouseId) {
      throw new BadRequestException('Cannot transfer stock to the same warehouse');
    }

    return this.db.transaction(async (tx) => {
      const product = await this.ensureProductExists(dto.productId, tx);
      this.assertNonSerializedProduct(product);
      // Lock both warehouses once in deterministic lexicographical order to prevent deadlocks
      for (const id of [dto.fromWarehouseId, dto.toWarehouseId].sort()) {
        await lockActiveWarehouse(id, tx);
      }

      const movementOut: NewStockMovement = {
        warehouseId: dto.fromWarehouseId,
        productId: dto.productId,
        movementType: 'TRANSFER_WAREHOUSE',
        quantity: -dto.quantity,
        responsibleUserId: dto.responsibleUserId ?? DEFAULT_SYSTEM_USER_ID,
        notes: dto.notes ? dto.notes.trim() : `Transfer to warehouse ${dto.toWarehouseId}`,
      };

      const movementIn: NewStockMovement = {
        warehouseId: dto.toWarehouseId,
        productId: dto.productId,
        movementType: 'TRANSFER_WAREHOUSE',
        quantity: dto.quantity,
        responsibleUserId: dto.responsibleUserId ?? DEFAULT_SYSTEM_USER_ID,
        notes: dto.notes ? dto.notes.trim() : `Transfer from warehouse ${dto.fromWarehouseId}`,
      };

      const sourceResult = await applyStockDeltaLocked(movementOut, -dto.quantity, tx);
      const destResult = await applyStockDeltaLocked(movementIn, dto.quantity, tx);

      return {
        sourceInventory: sourceResult.inventory!,
        destInventory: destResult.inventory!,
      };
    });
  }

  async adjustStock(
    dto: AdjustStockDto,
  ): Promise<{ inventory: WarehouseInventory; movement: StockMovement }> {
    if (dto.newQuantity < 0) {
      throw new BadRequestException('Adjusted stock quantity cannot be negative');
    }

    return this.db.transaction(async (tx) => {
      const product = await this.ensureProductExists(dto.productId, tx);
      this.assertNonSerializedProduct(product);
      await lockActiveWarehouse(dto.warehouseId, tx);

      // Lock existing inventory row before computing the delta
      const [current] = await tx
        .select()
        .from(schema.warehouseInventory)
        .where(
          and(
            eq(schema.warehouseInventory.warehouseId, dto.warehouseId),
            eq(schema.warehouseInventory.productId, dto.productId),
          ),
        )
        .for('update')
        .limit(1);

      const currentQty = current?.quantity ?? 0;
      if (!product.isActive && dto.newQuantity > currentQty) {
        this.assertActiveProduct(product);
      }

      const delta = dto.newQuantity - currentQty;

      const movement: NewStockMovement = {
        warehouseId: dto.warehouseId,
        productId: dto.productId,
        movementType: 'ADJUSTMENT',
        quantity: delta,
        responsibleUserId: dto.responsibleUserId ?? DEFAULT_SYSTEM_USER_ID,
        notes: dto.notes.trim(),
      };

      if (delta === 0 && !current) {
        const [inventory] = await tx
          .insert(schema.warehouseInventory)
          .values({
            warehouseId: dto.warehouseId,
            productId: dto.productId,
            quantity: 0,
          })
          .onConflictDoUpdate({
            target: [schema.warehouseInventory.warehouseId, schema.warehouseInventory.productId],
            set: { updatedAt: new Date() },
          })
          .returning();

        const [createdMovement] = await tx
          .insert(schema.stockMovements)
          .values(movement)
          .returning();

        return { inventory, movement: createdMovement };
      }

      const result = await applyStockDeltaLocked(movement, delta, tx);
      return { inventory: result.inventory!, movement: result.movement };
    });
  }

  async findAllStock(
    query: QueryInventoryDto,
  ): Promise<{ items: InventoryItemWithDetails[]; total: number }> {
    const conditions: (SQL | undefined)[] = [];
    if (query.warehouseId) {
      conditions.push(eq(schema.warehouseInventory.warehouseId, query.warehouseId));
    }
    if (query.productId) {
      conditions.push(eq(schema.warehouseInventory.productId, query.productId));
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
        .limit(query.limit)
        .offset(query.offset),
      this.db.select({ total: count() }).from(schema.warehouseInventory).where(whereClause),
    ]);

    const items: InventoryItemWithDetails[] = rows.map((r) => ({
      ...r.inventory,
      product: r.product,
      warehouse: r.warehouse,
    }));

    return { items, total: Number(total) };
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

  async findMovements(
    query: QueryStockMovementsDto,
  ): Promise<{ items: StockMovementWithDetails[]; total: number }> {
    const conditions: (SQL | undefined)[] = [];
    if (query.warehouseId) {
      conditions.push(eq(schema.stockMovements.warehouseId, query.warehouseId));
    }
    if (query.productId) {
      conditions.push(eq(schema.stockMovements.productId, query.productId));
    }
    if (query.movementType) {
      conditions.push(eq(schema.stockMovements.movementType, query.movementType));
    }
    if (query.technicianId) {
      conditions.push(eq(schema.stockMovements.technicianId, query.technicianId));
    }

    const whereClause = conditions.length ? and(...conditions) : undefined;

    const [rows, [{ total }]] = await Promise.all([
      this.buildMovementSelectQuery()
        .where(whereClause)
        .orderBy(desc(schema.stockMovements.createdAt))
        .limit(query.limit)
        .offset(query.offset),
      this.db.select({ total: count() }).from(schema.stockMovements).where(whereClause),
    ]);

    return {
      items: rows.map((row) => this.mapMovementRow(row)),
      total: Number(total),
    };
  }

  async findMovementById(id: string): Promise<StockMovementWithDetails> {
    const [row] = await this.buildMovementSelectQuery()
      .where(eq(schema.stockMovements.id, id))
      .limit(1);

    if (!row) {
      throw new NotFoundException(`Stock movement with ID "${id}" was not found`);
    }

    return this.mapMovementRow(row);
  }
}
