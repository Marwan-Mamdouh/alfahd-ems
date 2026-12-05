import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException, ConflictException } from '@nestjs/common';
import { InventoryService } from './inventory.service.js';
import { RepositoryService } from '../repository/repository.service.js';
import { validateActiveTechnician } from '../repository/repositories/users.repository.js';
import type { WarehouseInventory, StockMovement } from '../../database/schema/index.js';
import type {
  InboundStockDto,
  OutboundStockDto,
  ReturnStockDto,
  TransferStockDto,
  AdjustStockDto,
  QueryInventoryDto,
  QueryStockMovementsDto,
} from './dto/index.js';

describe('InventoryService', () => {
  let service: InventoryService;

  const mockWarehouseId = '11111111-1111-1111-1111-111111111111';
  const mockDestWarehouseId = '22222222-2222-2222-2222-222222222222';
  const mockProductId = '33333333-3333-3333-3333-333333333333';
  const mockTechId = '44444444-4444-4444-4444-444444444444';
  const mockUserId = '55555555-5555-5555-5555-555555555555';

  const mockWarehouse = {
    id: mockWarehouseId,
    name: 'Cairo Main Hub',
    isActive: true,
  };

  const mockDestWarehouse = {
    id: mockDestWarehouseId,
    name: 'Alexandria Branch',
    isActive: true,
  };

  const mockProduct = {
    id: mockProductId,
    name: 'Drop Cable 1-Core',
    sku: 'CAB-DROP-1C',
    lowStockThreshold: 10,
    isActive: true,
  };

  const mockInventory: WarehouseInventory = {
    id: '66666666-6666-6666-6666-666666666666',
    warehouseId: mockWarehouseId,
    productId: mockProductId,
    quantity: 100,
    updatedAt: new Date('2026-01-01T00:00:00Z'),
  };

  const mockStockMovement: StockMovement = {
    id: '77777777-7777-7777-7777-777777777777',
    warehouseId: mockWarehouseId,
    productId: mockProductId,
    movementType: 'INBOUND_SUPPLIER',
    quantity: 50,
    supplierName: 'El-Sewedy',
    technicianId: null,
    responsibleUserId: mockUserId,
    notes: 'Initial delivery',
    createdAt: new Date('2026-01-01T00:00:00Z'),
  };

  const mockInventoryRepo = {
    getStock: vi.fn(),
    getStockForUpdate: vi.fn(),
    findManyInventory: vi.fn(),
    recordMovementInTransaction: vi.fn(),
    executeTransferInTransaction: vi.fn(),
    findManyMovements: vi.fn(),
    findMovementById: vi.fn(),
  };

  const mockWarehousesRepo = {
    findById: vi.fn(),
    findByIdForUpdate: vi.fn(),
  };

  const mockProductsRepo = {
    findById: vi.fn(),
    findByIdForUpdate: vi.fn(),
  };

  const mockRoutersRepo = {
    countByProductId: vi.fn().mockResolvedValue(0),
  };

  const mockTechnicianUser = {
    id: mockTechId,
    name: 'Ali Tech',
    role: 'TECHNICIAN',
    status: 'ACTIVE',
    isActive: true,
  };

  const mockUsersRepo = {
    findById: vi.fn(),
    findByIdForUpdate: vi.fn(),
    ensureActiveTechnician: vi.fn(async (id: string, tx?: unknown, action?: string) => {
      const user = await mockUsersRepo.findByIdForUpdate(id, tx);
      return validateActiveTechnician(user, id, action);
    }),
  };

  const mockRepositoryService = {
    transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb({})),
    inventory: mockInventoryRepo,
    warehouses: mockWarehousesRepo,
    products: mockProductsRepo,
    routers: mockRoutersRepo,
    users: mockUsersRepo,
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    mockUsersRepo.findByIdForUpdate.mockResolvedValue(mockTechnicianUser);
    mockUsersRepo.findById.mockResolvedValue(mockTechnicianUser);

    mockProductsRepo.findByIdForUpdate.mockImplementation((id: string) =>
      mockProductsRepo.findById(id),
    );
    mockWarehousesRepo.findByIdForUpdate.mockImplementation((id: string) =>
      mockWarehousesRepo.findById(id),
    );

    mockWarehousesRepo.findById.mockResolvedValue({
      id: mockWarehouseId,
      name: 'Main Hub',
      isActive: true,
    });
    mockInventoryRepo.getStock.mockResolvedValue(mockInventory);
    mockInventoryRepo.getStockForUpdate.mockResolvedValue(mockInventory);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InventoryService,
        {
          provide: RepositoryService,
          useValue: mockRepositoryService,
        },
      ],
    }).compile();

    service = module.get<InventoryService>(InventoryService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('receiveInbound', () => {
    const dto: InboundStockDto = {
      warehouseId: mockWarehouseId,
      productId: mockProductId,
      quantity: 50,
      supplierName: 'El-Sewedy Electric',
      responsibleUserId: mockUserId,
      notes: 'Morning shipment',
    };

    it('should successfully receive inbound stock and log movement', async () => {
      mockWarehousesRepo.findById.mockResolvedValue(mockWarehouse);
      mockProductsRepo.findById.mockResolvedValue(mockProduct);
      mockInventoryRepo.getStock.mockResolvedValue(mockInventory); // current: 100
      mockInventoryRepo.recordMovementInTransaction.mockResolvedValue({
        inventory: { ...mockInventory, quantity: 150 },
        movement: mockStockMovement,
      });

      const result = await service.receiveInbound(dto);

      expect(mockWarehousesRepo.findById).toHaveBeenCalledWith(mockWarehouseId);
      expect(mockProductsRepo.findById).toHaveBeenCalledWith(mockProductId);
      expect(mockInventoryRepo.recordMovementInTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          warehouseId: mockWarehouseId,
          productId: mockProductId,
          movementType: 'INBOUND_SUPPLIER',
          quantity: 50,
          supplierName: 'El-Sewedy Electric',
        }),
        150, // newQuantity = 100 + 50
        expect.anything(),
      );
      expect(result.inventory.quantity).toBe(150);
    });

    it('should throw NotFoundException if warehouse does not exist', async () => {
      mockWarehousesRepo.findById.mockResolvedValue(null);

      await expect(service.receiveInbound(dto)).rejects.toThrow(NotFoundException);
      expect(mockInventoryRepo.recordMovementInTransaction).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException if warehouse is deactivated', async () => {
      mockWarehousesRepo.findById.mockResolvedValue({ ...mockWarehouse, isActive: false });

      await expect(service.receiveInbound(dto)).rejects.toThrow(BadRequestException);
      expect(mockInventoryRepo.recordMovementInTransaction).not.toHaveBeenCalled();
    });

    it('should throw NotFoundException if product does not exist', async () => {
      mockWarehousesRepo.findById.mockResolvedValue(mockWarehouse);
      mockProductsRepo.findById.mockResolvedValue(null);

      await expect(service.receiveInbound(dto)).rejects.toThrow(NotFoundException);
      expect(mockInventoryRepo.recordMovementInTransaction).not.toHaveBeenCalled();
    });
  });

  describe('issueOutbound', () => {
    const dto: OutboundStockDto = {
      warehouseId: mockWarehouseId,
      productId: mockProductId,
      technicianId: mockTechId,
      quantity: 30,
      responsibleUserId: mockUserId,
    };

    it('should issue outbound stock when sufficient stock exists', async () => {
      mockWarehousesRepo.findById.mockResolvedValue(mockWarehouse);
      mockProductsRepo.findById.mockResolvedValue(mockProduct);
      mockInventoryRepo.getStock.mockResolvedValue(mockInventory); // current: 100
      mockInventoryRepo.recordMovementInTransaction.mockResolvedValue({
        inventory: { ...mockInventory, quantity: 70 },
        movement: { ...mockStockMovement, movementType: 'OUTBOUND_TECHNICIAN' },
      });

      const result = await service.issueOutbound(dto);

      expect(mockInventoryRepo.recordMovementInTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          movementType: 'OUTBOUND_TECHNICIAN',
          quantity: 30,
          technicianId: mockTechId,
        }),
        70, // 100 - 30
        expect.anything(),
      );
      expect(result.inventory.quantity).toBe(70);
    });

    it('should throw BadRequestException if available stock is insufficient', async () => {
      mockWarehousesRepo.findById.mockResolvedValue(mockWarehouse);
      mockProductsRepo.findById.mockResolvedValue(mockProduct);
      mockInventoryRepo.getStock.mockResolvedValue({ ...mockInventory, quantity: 20 });

      await expect(service.issueOutbound({ ...dto, quantity: 50 })).rejects.toThrow(
        BadRequestException,
      );
      expect(mockInventoryRepo.recordMovementInTransaction).not.toHaveBeenCalled();
    });

    it('should throw NotFoundException if target technician does not exist', async () => {
      mockWarehousesRepo.findById.mockResolvedValue(mockWarehouse);
      mockProductsRepo.findById.mockResolvedValue(mockProduct);
      mockUsersRepo.findByIdForUpdate.mockResolvedValue(null);

      await expect(service.issueOutbound(dto)).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException if target employee is not a TECHNICIAN', async () => {
      mockWarehousesRepo.findById.mockResolvedValue(mockWarehouse);
      mockProductsRepo.findById.mockResolvedValue(mockProduct);
      mockUsersRepo.findByIdForUpdate.mockResolvedValue({
        ...mockTechnicianUser,
        role: 'ADMIN',
      });

      await expect(service.issueOutbound(dto)).rejects.toThrow(BadRequestException);
    });

    it('should throw ConflictException if target technician is ON_LEAVE or INACTIVE', async () => {
      mockWarehousesRepo.findById.mockResolvedValue(mockWarehouse);
      mockProductsRepo.findById.mockResolvedValue(mockProduct);
      mockUsersRepo.findByIdForUpdate.mockResolvedValue({
        ...mockTechnicianUser,
        status: 'ON_LEAVE',
      });

      await expect(service.issueOutbound(dto)).rejects.toThrow(ConflictException);
    });
  });

  describe('receiveReturn', () => {
    const dto: ReturnStockDto = {
      warehouseId: mockWarehouseId,
      productId: mockProductId,
      technicianId: mockTechId,
      quantity: 10,
      responsibleUserId: mockUserId,
    };

    it('should receive returned stock from technician', async () => {
      mockWarehousesRepo.findById.mockResolvedValue(mockWarehouse);
      mockProductsRepo.findById.mockResolvedValue(mockProduct);
      mockInventoryRepo.getStock.mockResolvedValue(mockInventory); // 100
      mockInventoryRepo.recordMovementInTransaction.mockResolvedValue({
        inventory: { ...mockInventory, quantity: 110 },
        movement: { ...mockStockMovement, movementType: 'RETURN_TECHNICIAN' },
      });

      const result = await service.receiveReturn(dto);

      expect(mockInventoryRepo.recordMovementInTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          movementType: 'RETURN_TECHNICIAN',
          quantity: 10,
        }),
        110,
        expect.anything(),
      );
      expect(result.inventory.quantity).toBe(110);
    });
  });

  describe('transferStock', () => {
    const dto: TransferStockDto = {
      fromWarehouseId: mockWarehouseId,
      toWarehouseId: mockDestWarehouseId,
      productId: mockProductId,
      quantity: 40,
      responsibleUserId: mockUserId,
    };

    it('should transfer stock between two warehouses atomically', async () => {
      mockWarehousesRepo.findById
        .mockResolvedValueOnce(mockWarehouse)
        .mockResolvedValueOnce(mockDestWarehouse);
      mockProductsRepo.findById.mockResolvedValue(mockProduct);
      mockInventoryRepo.getStock
        .mockResolvedValueOnce({ ...mockInventory, quantity: 100 }) // source: 100
        .mockResolvedValueOnce({ ...mockInventory, quantity: 10 }); // dest: 10
      mockInventoryRepo.executeTransferInTransaction.mockResolvedValue({
        sourceInventory: { ...mockInventory, quantity: 60 },
        destInventory: { ...mockInventory, quantity: 50 },
      });

      const result = await service.transferStock(dto);

      expect(mockInventoryRepo.executeTransferInTransaction).toHaveBeenCalledWith(
        mockWarehouseId,
        mockDestWarehouseId,
        mockProductId,
        40,
        60, // source: 100 - 40
        50, // dest: 10 + 40
        expect.objectContaining({ movementType: 'TRANSFER_WAREHOUSE' }),
        expect.objectContaining({ movementType: 'TRANSFER_WAREHOUSE' }),
        expect.anything(),
      );
      expect(result.sourceInventory.quantity).toBe(60);
      expect(result.destInventory.quantity).toBe(50);
    });

    it('should throw BadRequestException if transferring to the same warehouse', async () => {
      await expect(
        service.transferStock({
          ...dto,
          fromWarehouseId: mockWarehouseId,
          toWarehouseId: mockWarehouseId,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if destination warehouse is deactivated', async () => {
      mockWarehousesRepo.findById
        .mockResolvedValueOnce(mockWarehouse)
        .mockResolvedValueOnce({ ...mockDestWarehouse, isActive: false });
      mockProductsRepo.findById.mockResolvedValue(mockProduct);

      await expect(service.transferStock(dto)).rejects.toThrow(BadRequestException);
      expect(mockInventoryRepo.executeTransferInTransaction).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException if source warehouse has insufficient stock', async () => {
      mockWarehousesRepo.findById
        .mockResolvedValueOnce(mockWarehouse)
        .mockResolvedValueOnce(mockDestWarehouse);
      mockProductsRepo.findById.mockResolvedValue(mockProduct);
      mockInventoryRepo.getStock.mockResolvedValueOnce({ ...mockInventory, quantity: 15 }); // only 15 available

      await expect(service.transferStock(dto)).rejects.toThrow(BadRequestException);
      expect(mockInventoryRepo.executeTransferInTransaction).not.toHaveBeenCalled();
    });
  });

  describe('adjustStock', () => {
    const dto: AdjustStockDto = {
      warehouseId: mockWarehouseId,
      productId: mockProductId,
      newQuantity: 95,
      notes: 'Damaged 5 units during inspection',
      responsibleUserId: mockUserId,
    };

    it('should adjust physical stock with justification notes', async () => {
      mockWarehousesRepo.findById.mockResolvedValue(mockWarehouse);
      mockProductsRepo.findById.mockResolvedValue(mockProduct);
      mockInventoryRepo.getStock.mockResolvedValue(mockInventory); // 100
      mockInventoryRepo.recordMovementInTransaction.mockResolvedValue({
        inventory: { ...mockInventory, quantity: 95 },
        movement: { ...mockStockMovement, movementType: 'ADJUSTMENT' },
      });

      const result = await service.adjustStock(dto);

      expect(mockInventoryRepo.recordMovementInTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          movementType: 'ADJUSTMENT',
          quantity: -5, // delta = 95 - 100
          notes: 'Damaged 5 units during inspection',
        }),
        95,
        expect.anything(),
      );
      expect(result.inventory.quantity).toBe(95);
    });
  });

  describe('findAllStock', () => {
    it('should return paginated stock levels', async () => {
      const query: QueryInventoryDto = { limit: 10, offset: 0 };
      const expected = { items: [mockInventory as never], total: 1 };
      mockInventoryRepo.findManyInventory.mockResolvedValue(expected);

      const result = await service.findAllStock(query);

      expect(mockInventoryRepo.findManyInventory).toHaveBeenCalledWith(query);
      expect(result).toEqual(expected);
    });
  });

  describe('findMovements', () => {
    it('should return paginated movements audit trail', async () => {
      const query: QueryStockMovementsDto = { limit: 10, offset: 0 };
      const expected = { items: [mockStockMovement], total: 1 };
      mockInventoryRepo.findManyMovements.mockResolvedValue(expected);

      const result = await service.findMovements(query);

      expect(mockInventoryRepo.findManyMovements).toHaveBeenCalledWith(query);
      expect(result).toEqual(expected);
    });
  });

  describe('findMovementById', () => {
    it('should return movement by id', async () => {
      mockInventoryRepo.findMovementById.mockResolvedValue(mockStockMovement);

      const result = await service.findMovementById(mockStockMovement.id);

      expect(mockInventoryRepo.findMovementById).toHaveBeenCalledWith(mockStockMovement.id);
      expect(result).toEqual(mockStockMovement);
    });

    it('should throw NotFoundException if movement does not exist', async () => {
      mockInventoryRepo.findMovementById.mockResolvedValue(null);

      await expect(service.findMovementById('non-existent-id')).rejects.toThrow(NotFoundException);
    });
  });

  describe('Protection of serialized SKUs against quantity-only writes', () => {
    const mockRouterProduct = {
      id: 'router-prod-id',
      name: 'Wi-Fi 6 Router',
      sku: 'RTR-WIFI6-01',
      category: 'Routers',
      isSerialized: true,
      lowStockThreshold: 5,
    };

    beforeEach(() => {
      mockWarehousesRepo.findById.mockResolvedValue(mockWarehouse);
      mockProductsRepo.findById.mockResolvedValue(mockRouterProduct);
      mockRoutersRepo.countByProductId.mockResolvedValue(0);
    });

    it('rejects receiveInbound on serialized SKU with 400 Bad Request', async () => {
      await expect(
        service.receiveInbound({
          warehouseId: mockWarehouseId,
          productId: 'router-prod-id',
          quantity: 10,
          supplierName: 'Huawei',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects issueOutbound on serialized SKU with 400 Bad Request', async () => {
      await expect(
        service.issueOutbound({
          warehouseId: mockWarehouseId,
          productId: 'router-prod-id',
          quantity: 2,
          technicianId: mockTechId,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects receiveReturn on serialized SKU with 400 Bad Request', async () => {
      await expect(
        service.receiveReturn({
          warehouseId: mockWarehouseId,
          productId: 'router-prod-id',
          quantity: 1,
          technicianId: mockTechId,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects transferStock on serialized SKU with 400 Bad Request', async () => {
      mockWarehousesRepo.findById.mockResolvedValue(mockDestWarehouse);
      await expect(
        service.transferStock({
          fromWarehouseId: mockWarehouseId,
          toWarehouseId: mockDestWarehouseId,
          productId: 'router-prod-id',
          quantity: 3,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects adjustStock on serialized SKU with 400 Bad Request (preventing zero-stock bypass)', async () => {
      await expect(
        service.adjustStock({
          warehouseId: mockWarehouseId,
          productId: 'router-prod-id',
          newQuantity: 0,
          notes: 'Attempted generic zero stock adjustment',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('identifies serialized SKU by persisted classification when category is generic', async () => {
      const genericProduct = {
        id: 'generic-hardware-prod',
        name: 'Enterprise Box',
        sku: 'BOX-ENT-99',
        category: 'Hardware',
        isSerialized: true,
      };
      mockProductsRepo.findById.mockResolvedValue(genericProduct);
      mockRoutersRepo.countByProductId.mockResolvedValue(5);

      await expect(
        service.adjustStock({
          warehouseId: mockWarehouseId,
          productId: genericProduct.id,
          newQuantity: 0,
          notes: 'Trying to zero out box with 5 registered routers',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('Protection of deactivated products against stock-creating writes', () => {
    const inactiveProduct = {
      ...mockProduct,
      isActive: false,
    };

    beforeEach(() => {
      mockWarehousesRepo.findById.mockResolvedValue(mockWarehouse);
      mockProductsRepo.findById.mockResolvedValue(inactiveProduct);
    });

    it('rejects receiveInbound on deactivated product with BadRequestException', async () => {
      await expect(
        service.receiveInbound({
          warehouseId: mockWarehouseId,
          productId: mockProductId,
          quantity: 10,
          supplierName: 'El-Sewedy',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockInventoryRepo.recordMovementInTransaction).not.toHaveBeenCalled();
    });

    it('rejects receiveReturn on deactivated product with BadRequestException', async () => {
      await expect(
        service.receiveReturn({
          warehouseId: mockWarehouseId,
          productId: mockProductId,
          quantity: 5,
          technicianId: mockTechId,
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockInventoryRepo.recordMovementInTransaction).not.toHaveBeenCalled();
    });

    it('rejects upward adjustStock on deactivated product with BadRequestException', async () => {
      mockInventoryRepo.getStock.mockResolvedValue({ ...mockInventory, quantity: 10 });

      await expect(
        service.adjustStock({
          warehouseId: mockWarehouseId,
          productId: mockProductId,
          newQuantity: 25,
          notes: 'Trying to increase stock on deactivated product',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockInventoryRepo.recordMovementInTransaction).not.toHaveBeenCalled();
    });

    it('allows downward or equal adjustStock cleanup on deactivated product', async () => {
      mockInventoryRepo.getStock.mockResolvedValue({ ...mockInventory, quantity: 10 });
      mockInventoryRepo.recordMovementInTransaction.mockResolvedValue({
        inventory: { ...mockInventory, quantity: 0 },
        movement: { ...mockStockMovement, movementType: 'ADJUSTMENT', quantity: -10 },
      });

      const result = await service.adjustStock({
        warehouseId: mockWarehouseId,
        productId: mockProductId,
        newQuantity: 0,
        notes: 'Cleaning up legacy stock before archival',
      });

      expect(result.inventory.quantity).toBe(0);
      expect(mockInventoryRepo.recordMovementInTransaction).toHaveBeenCalledTimes(1);
    });
  });
});
