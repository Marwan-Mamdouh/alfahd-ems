import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type * as schema from '../../database/schema/index.js';
import { RepositoryService } from '../repository/repository.service.js';
import type {
  WarehouseInventory,
  StockMovement,
  NewStockMovement,
  Product,
} from '../../database/schema/index.js';
import type { Warehouse } from '../warehouses/warehouse.types.js';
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

@Injectable()
export class InventoryService {
  constructor(private readonly repo: RepositoryService) {}

  private async ensureWarehouseExists(
    warehouseId: string,
    tx: NodePgDatabase<typeof schema>,
  ): Promise<Warehouse> {
    const warehouse = await this.repo.warehouses.findByIdForUpdate(warehouseId, tx);
    if (!warehouse) {
      throw new NotFoundException(`Warehouse with ID "${warehouseId}" was not found`);
    }
    if (!warehouse.isActive) {
      throw new BadRequestException(
        'Cannot perform inventory operations on a deactivated warehouse',
      );
    }
    return warehouse;
  }

  private async ensureProductExists(
    productId: string,
    tx: NodePgDatabase<typeof schema>,
  ): Promise<Product> {
    const product = await this.repo.products.findByIdForUpdate(productId, tx);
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

  async receiveInbound(
    dto: InboundStockDto,
  ): Promise<{ inventory: WarehouseInventory; movement: StockMovement }> {
    return this.repo.transaction(async (tx) => {
      const product = await this.ensureProductExists(dto.productId, tx);
      this.assertNonSerializedProduct(product);
      this.assertActiveProduct(product);
      await this.ensureWarehouseExists(dto.warehouseId, tx);

      const current = await this.repo.inventory.getStock(dto.warehouseId, dto.productId, tx);
      const currentQty = current?.quantity ?? 0;
      const newQuantity = currentQty + dto.quantity;

      const movement: NewStockMovement = {
        warehouseId: dto.warehouseId,
        productId: dto.productId,
        movementType: 'INBOUND_SUPPLIER',
        quantity: dto.quantity,
        supplierName: dto.supplierName.trim(),
        responsibleUserId: dto.responsibleUserId ?? DEFAULT_SYSTEM_USER_ID,
        notes: dto.notes ? dto.notes.trim() : null,
      };

      return this.repo.inventory.recordMovementInTransaction(movement, newQuantity, tx);
    });
  }

  async issueOutbound(
    dto: OutboundStockDto,
  ): Promise<{ inventory: WarehouseInventory; movement: StockMovement }> {
    return this.repo.transaction(async (tx) => {
      const product = await this.ensureProductExists(dto.productId, tx);
      this.assertNonSerializedProduct(product);
      await this.ensureWarehouseExists(dto.warehouseId, tx);
      await this.repo.users.ensureActiveTechnician(dto.technicianId, tx, 'issue or return stock');

      const current = await this.repo.inventory.getStock(dto.warehouseId, dto.productId, tx);
      const currentQty = current?.quantity ?? 0;

      if (currentQty < dto.quantity) {
        throw new BadRequestException(
          `Insufficient stock: available ${currentQty}, requested ${dto.quantity}`,
        );
      }

      const newQuantity = currentQty - dto.quantity;

      const movement: NewStockMovement = {
        warehouseId: dto.warehouseId,
        productId: dto.productId,
        movementType: 'OUTBOUND_TECHNICIAN',
        quantity: dto.quantity,
        technicianId: dto.technicianId,
        responsibleUserId: dto.responsibleUserId ?? DEFAULT_SYSTEM_USER_ID,
        notes: dto.notes ? dto.notes.trim() : null,
      };

      return this.repo.inventory.recordMovementInTransaction(movement, newQuantity, tx);
    });
  }

  async receiveReturn(
    dto: ReturnStockDto,
  ): Promise<{ inventory: WarehouseInventory; movement: StockMovement }> {
    return this.repo.transaction(async (tx) => {
      const product = await this.ensureProductExists(dto.productId, tx);
      this.assertNonSerializedProduct(product);
      this.assertActiveProduct(product);
      await this.ensureWarehouseExists(dto.warehouseId, tx);
      await this.repo.users.ensureActiveTechnician(dto.technicianId, tx, 'issue or return stock');

      const current = await this.repo.inventory.getStock(dto.warehouseId, dto.productId, tx);
      const currentQty = current?.quantity ?? 0;
      const newQuantity = currentQty + dto.quantity;

      const movement: NewStockMovement = {
        warehouseId: dto.warehouseId,
        productId: dto.productId,
        movementType: 'RETURN_TECHNICIAN',
        quantity: dto.quantity,
        technicianId: dto.technicianId,
        responsibleUserId: dto.responsibleUserId ?? DEFAULT_SYSTEM_USER_ID,
        notes: dto.notes ? dto.notes.trim() : null,
      };

      return this.repo.inventory.recordMovementInTransaction(movement, newQuantity, tx);
    });
  }

  async transferStock(
    dto: TransferStockDto,
  ): Promise<{ sourceInventory: WarehouseInventory; destInventory: WarehouseInventory }> {
    if (dto.fromWarehouseId === dto.toWarehouseId) {
      throw new BadRequestException('Cannot transfer stock to the same warehouse');
    }

    return this.repo.transaction(async (tx) => {
      const product = await this.ensureProductExists(dto.productId, tx);
      this.assertNonSerializedProduct(product);
      for (const id of [dto.fromWarehouseId, dto.toWarehouseId].sort())
        await this.ensureWarehouseExists(id, tx);

      const sourceCurrent = await this.repo.inventory.getStock(
        dto.fromWarehouseId,
        dto.productId,
        tx,
      );
      const sourceQty = sourceCurrent?.quantity ?? 0;

      if (sourceQty < dto.quantity) {
        throw new BadRequestException(
          `Insufficient stock in source warehouse: available ${sourceQty}, requested ${dto.quantity}`,
        );
      }

      const destCurrent = await this.repo.inventory.getStock(dto.toWarehouseId, dto.productId, tx);
      const destQty = destCurrent?.quantity ?? 0;

      const sourceNewQty = sourceQty - dto.quantity;
      const destNewQty = destQty + dto.quantity;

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

      return this.repo.inventory.executeTransferInTransaction(
        dto.fromWarehouseId,
        dto.toWarehouseId,
        dto.productId,
        dto.quantity,
        sourceNewQty,
        destNewQty,
        movementOut,
        movementIn,
        tx,
      );
    });
  }

  async adjustStock(
    dto: AdjustStockDto,
  ): Promise<{ inventory: WarehouseInventory; movement: StockMovement }> {
    return this.repo.transaction(async (tx) => {
      const product = await this.ensureProductExists(dto.productId, tx);
      this.assertNonSerializedProduct(product);
      await this.ensureWarehouseExists(dto.warehouseId, tx);

      const current = await this.repo.inventory.getStock(dto.warehouseId, dto.productId, tx);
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

      return this.repo.inventory.recordMovementInTransaction(movement, dto.newQuantity, tx);
    });
  }

  async findAllStock(
    query: QueryInventoryDto,
  ): Promise<{ items: InventoryItemWithDetails[]; total: number }> {
    return this.repo.inventory.findManyInventory({
      warehouseId: query.warehouseId,
      productId: query.productId,
      limit: query.limit,
      offset: query.offset,
    });
  }

  async findMovements(
    query: QueryStockMovementsDto,
  ): Promise<{ items: StockMovementWithDetails[]; total: number }> {
    return this.repo.inventory.findManyMovements({
      warehouseId: query.warehouseId,
      productId: query.productId,
      movementType: query.movementType,
      technicianId: query.technicianId,
      limit: query.limit,
      offset: query.offset,
    });
  }

  async findMovementById(id: string): Promise<StockMovementWithDetails> {
    const movement = await this.repo.inventory.findMovementById(id);
    if (!movement) {
      throw new NotFoundException(`Stock movement with ID "${id}" was not found`);
    }

    return movement;
  }
}
