import {
  Injectable,
  Inject,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { and, count, eq, ilike, inArray, lte, or, sql, sum, type SQL } from 'drizzle-orm';
import { DRIZZLE, type Db, type DbOrTx } from '../../database/database.module.js';
import {
  products,
  routers,
  warehouseInventory,
  type Product,
  type ProductWithStock,
} from '../../database/schema/index.js';
import type { CreateProductDto, UpdateProductDto, QueryProductsDto } from './dto/index.js';

const ACTIVE_ROUTER_STATUSES = [
  'AVAILABLE',
  'ASSIGNED_TO_TECHNICIAN',
  'INSTALLED_AT_CUSTOMER',
  'UNDER_REPAIR',
] as const;

@Injectable()
export class ProductsService {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  private async findBySku(sku: string, dbOrTx: DbOrTx): Promise<Product | undefined> {
    const [record] = await dbOrTx
      .select()
      .from(products)
      .where(eq(products.sku, sku.trim().toUpperCase()))
      .limit(1);

    return record;
  }

  private async findByIdForUpdate(id: string, tx: DbOrTx): Promise<Product | undefined> {
    // NO KEY UPDATE serializes classification writers without conflicting with
    // foreign-key key-share locks taken by router and inventory writes.
    const [product] = await tx
      .select()
      .from(products)
      .where(eq(products.id, id))
      .for('no key update')
      .limit(1);

    return product;
  }

  private async countProductStock(productId: string, tx: DbOrTx): Promise<number> {
    const [result] = await tx
      .select({ total: sum(warehouseInventory.quantity).mapWith(Number) })
      .from(warehouseInventory)
      .where(eq(warehouseInventory.productId, productId));

    return result?.total ?? 0;
  }

  private async countActiveRouters(productId: string, tx: DbOrTx): Promise<number> {
    const [{ total }] = await tx
      .select({ total: count() })
      .from(routers)
      .where(
        and(eq(routers.productId, productId), inArray(routers.status, [...ACTIVE_ROUTER_STATUSES])),
      );

    return Number(total);
  }

  private async assertCanDeactivateProduct(productId: string, tx: DbOrTx): Promise<void> {
    const currentStock = await this.countProductStock(productId, tx);
    if (currentStock > 0) {
      throw new ConflictException(
        `Cannot deactivate product holding active inventory (${currentStock} units in stock)`,
      );
    }

    const activeRouters = await this.countActiveRouters(productId, tx);
    if (activeRouters > 0) {
      throw new ConflictException(
        `Cannot deactivate product with active router hardware assets (${activeRouters} units active)`,
      );
    }
  }

  async createProduct(dto: CreateProductDto): Promise<Product> {
    const normalizedSku = dto.sku.trim().toUpperCase();

    return this.db.transaction(async (tx) => {
      const existing = await this.findBySku(normalizedSku, tx);
      if (existing) {
        throw new ConflictException(`Product with SKU "${normalizedSku}" already exists`);
      }

      const [created] = await tx
        .insert(products)
        .values({
          name: dto.name.trim(),
          sku: normalizedSku,
          model: dto.model.trim(),
          category: dto.category.trim(),
          description: dto.description ? dto.description.trim() : null,
          lowStockThreshold: dto.lowStockThreshold ?? 10,
        })
        .returning();

      return created;
    });
  }

  async findAll(query: QueryProductsDto): Promise<{ items: ProductWithStock[]; total: number }> {
    const whereConditions: (SQL | undefined)[] = [];

    if (query.search) {
      whereConditions.push(
        or(
          ilike(products.name, `%${query.search}%`),
          ilike(products.sku, `%${query.search}%`),
          ilike(products.model, `%${query.search}%`),
        ),
      );
    }

    if (query.category) {
      whereConditions.push(eq(products.category, query.category));
    }

    if (query.activeOnly || query.isActive === true) {
      whereConditions.push(eq(products.isActive, true));
    } else if (query.isActive === false) {
      whereConditions.push(eq(products.isActive, false));
    }

    const totalStockCol = sql<number>`coalesce(sum(${warehouseInventory.quantity}), 0)`.mapWith(
      Number,
    );
    const whereClause = whereConditions.length ? and(...whereConditions) : undefined;

    const rows = await this.db
      .select({
        product: products,
        totalStock: totalStockCol,
      })
      .from(products)
      .leftJoin(warehouseInventory, eq(products.id, warehouseInventory.productId))
      .where(whereClause)
      .groupBy(products.id)
      .having(query.isLowStock ? lte(totalStockCol, products.lowStockThreshold) : undefined)
      .limit(query.limit)
      .offset(query.offset);

    const items: ProductWithStock[] = rows.map(({ product, totalStock }) => ({
      ...product,
      totalStock,
      isLowStock: totalStock <= product.lowStockThreshold,
    }));

    const [{ total }] = await this.db.select({ total: count() }).from(products).where(whereClause);

    return { items, total: Number(total) };
  }

  async findById(id: string): Promise<ProductWithStock> {
    const totalStockCol = sql<number>`coalesce(sum(${warehouseInventory.quantity}), 0)`.mapWith(
      Number,
    );

    const [record] = await this.db
      .select({
        product: products,
        totalStock: totalStockCol,
      })
      .from(products)
      .leftJoin(warehouseInventory, eq(products.id, warehouseInventory.productId))
      .where(eq(products.id, id))
      .groupBy(products.id)
      .limit(1);

    if (!record) {
      throw new NotFoundException(`Product with ID "${id}" was not found`);
    }

    return {
      ...record.product,
      totalStock: record.totalStock,
      isLowStock: record.totalStock <= record.product.lowStockThreshold,
    };
  }

  async update(id: string, dto: UpdateProductDto): Promise<Product> {
    return this.db.transaction(async (tx) => {
      const existing = await this.findByIdForUpdate(id, tx);
      if (!existing) {
        throw new NotFoundException(`Product with ID "${id}" was not found`);
      }

      const updates: Partial<typeof products.$inferInsert> = {};

      if (dto.name !== undefined) updates.name = dto.name.trim();
      if (dto.model !== undefined) updates.model = dto.model.trim();
      if (dto.category !== undefined) updates.category = dto.category.trim();
      if (dto.description !== undefined) {
        updates.description = dto.description ? dto.description.trim() : null;
      }
      if (dto.lowStockThreshold !== undefined) {
        if (dto.lowStockThreshold < 0) {
          throw new BadRequestException('Low stock threshold cannot be negative');
        }
        updates.lowStockThreshold = dto.lowStockThreshold;
      }

      if (dto.sku !== undefined) {
        const normalizedSku = dto.sku.trim().toUpperCase();
        if (normalizedSku !== existing.sku) {
          const skuConflict = await this.findBySku(normalizedSku, tx);
          if (skuConflict && skuConflict.id !== id) {
            throw new ConflictException(
              `SKU "${normalizedSku}" is already in use by another product`,
            );
          }
          updates.sku = normalizedSku;
        }
      }

      if (Object.keys(updates).length === 0) {
        return existing;
      }

      updates.updatedAt = new Date();

      const [updated] = await tx
        .update(products)
        .set(updates)
        .where(eq(products.id, id))
        .returning();

      if (!updated) {
        throw new NotFoundException(`Product with ID "${id}" was not found`);
      }

      return updated;
    });
  }

  async remove(id: string): Promise<void> {
    return this.db.transaction(async (tx) => {
      const existing = await this.findByIdForUpdate(id, tx);
      if (!existing) {
        throw new NotFoundException(`Product with ID "${id}" was not found`);
      }

      await this.assertCanDeactivateProduct(id, tx);

      if (existing.isActive) {
        await tx
          .update(products)
          .set({ isActive: false, updatedAt: new Date() })
          .where(eq(products.id, id));
      }
    });
  }

  async reactivate(id: string): Promise<void> {
    return this.db.transaction(async (tx) => {
      const existing = await this.findByIdForUpdate(id, tx);
      if (!existing) {
        throw new NotFoundException(`Product with ID "${id}" was not found`);
      }

      if (existing.isActive) {
        return;
      }

      await tx
        .update(products)
        .set({ isActive: true, updatedAt: new Date() })
        .where(eq(products.id, id));
    });
  }
}
