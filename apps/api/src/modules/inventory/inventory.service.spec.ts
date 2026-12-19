import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException, ConflictException } from '@nestjs/common';
import { Role } from '@alfahd/types';
import { createPgliteTestDb, type PgliteTestDb } from '../../../test/helpers/pglite-db.js';
import { DRIZZLE, type Db } from '../../database/database.module.js';
import * as schema from '../../database/schema/index.js';
import { EmailService } from '../../email/email.service.js';
import { SessionService } from '../../redis/session.service.js';
import { UsersService } from '../../users/users.service.js';
import { InventoryService } from './inventory.service.js';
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
  let harness: PgliteTestDb;
  let moduleRef: TestingModule;
  let service: InventoryService;
  let db: Db;

  const mockWarehouseId = '11111111-1111-4111-8111-111111111111';
  const mockDestWarehouseId = '22222222-2222-4222-8222-222222222222';
  const mockInactiveWarehouseId = '22222222-2222-4222-8222-999999999999';
  const mockProductId = '33333333-3333-4333-8333-333333333333';
  const mockRouterProductId = '33333333-3333-4333-8333-444444444444';
  const mockInactiveProductId = '33333333-3333-4333-8333-555555555555';
  const mockTechId = '44444444-4444-4444-8444-444444444444';
  const mockOnLeaveTechId = '44444444-4444-4444-8444-999999999999';
  const mockUserId = '55555555-5555-4555-8555-555555555555';
  const nonExistentId = '99999999-9999-4999-8999-999999999999';

  beforeAll(async () => {
    harness = await createPgliteTestDb();
    moduleRef = await Test.createTestingModule({
      providers: [
        { provide: DRIZZLE, useValue: harness.db },
        InventoryService,
        UsersService,
        { provide: EmailService, useValue: {} },
        { provide: SessionService, useValue: {} },
      ],
    }).compile();

    service = moduleRef.get(InventoryService);
    db = moduleRef.get<Db>(DRIZZLE);
  });

  afterAll(async () => {
    await moduleRef?.close();
    await harness?.close();
  });

  beforeEach(async () => {
    await harness.reset();

    await db.insert(schema.warehouses).values([
      {
        id: mockWarehouseId,
        name: 'Cairo Main Hub',
        address: 'Cairo',
        gpsLat: 30.0444,
        gpsLng: 31.2357,
        isActive: true,
      },
      {
        id: mockDestWarehouseId,
        name: 'Alexandria Branch',
        address: 'Alexandria',
        gpsLat: 31.2001,
        gpsLng: 29.9187,
        isActive: true,
      },
      {
        id: mockInactiveWarehouseId,
        name: 'Deactivated Hub',
        address: 'Giza',
        gpsLat: 30.0131,
        gpsLng: 31.2089,
        isActive: false,
      },
    ]);

    await db.insert(schema.users).values([
      {
        id: mockUserId,
        name: 'Admin User',
        email: 'admin@alfahd.local',
        passwordHash: 'hash',
        role: Role.ADMIN,
        status: 'ACTIVE',
        isActive: true,
      },
      {
        id: mockTechId,
        name: 'Ali Tech',
        email: 'ali.tech@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        status: 'ACTIVE',
        assignedWarehouseId: mockWarehouseId,
        isActive: true,
      },
      {
        id: mockOnLeaveTechId,
        name: 'Leave Tech',
        email: 'leave.tech@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        status: 'ON_LEAVE',
        assignedWarehouseId: mockWarehouseId,
        isActive: true,
      },
    ]);

    await db.insert(schema.products).values([
      {
        id: mockProductId,
        name: 'Drop Cable 1-Core',
        sku: 'CAB-DROP-1C',
        model: 'Standard',
        category: 'Cables',
        lowStockThreshold: 10,
        isSerialized: false,
        isActive: true,
      },
      {
        id: mockRouterProductId,
        name: 'Wi-Fi 6 Router',
        sku: 'RTR-WIFI6-01',
        model: 'AX3000',
        category: 'Routers',
        lowStockThreshold: 5,
        isSerialized: true,
        isActive: true,
      },
      {
        id: mockInactiveProductId,
        name: 'Archived Cable',
        sku: 'CAB-ARCH-01',
        model: 'Legacy',
        category: 'Cables',
        lowStockThreshold: 5,
        isSerialized: false,
        isActive: false,
      },
    ]);

    await db.insert(schema.warehouseInventory).values({
      warehouseId: mockWarehouseId,
      productId: mockProductId,
      quantity: 100,
    });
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
      const result = await service.receiveInbound(dto);

      expect(result.inventory.quantity).toBe(150);
      expect(result.movement).toMatchObject({
        warehouseId: mockWarehouseId,
        productId: mockProductId,
        movementType: 'INBOUND_SUPPLIER',
        quantity: 50,
        supplierName: 'El-Sewedy Electric',
      });
    });

    it('should throw NotFoundException if warehouse does not exist', async () => {
      await expect(service.receiveInbound({ ...dto, warehouseId: nonExistentId })).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw BadRequestException if warehouse is deactivated', async () => {
      await expect(
        service.receiveInbound({ ...dto, warehouseId: mockInactiveWarehouseId }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException if product does not exist', async () => {
      await expect(service.receiveInbound({ ...dto, productId: nonExistentId })).rejects.toThrow(
        NotFoundException,
      );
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
      const result = await service.issueOutbound(dto);

      expect(result.inventory.quantity).toBe(70);
      expect(result.movement).toMatchObject({
        movementType: 'OUTBOUND_TECHNICIAN',
        quantity: 30,
        technicianId: mockTechId,
      });
    });

    it('should throw BadRequestException if available stock is insufficient', async () => {
      await expect(service.issueOutbound({ ...dto, quantity: 150 })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw NotFoundException if target technician does not exist', async () => {
      await expect(service.issueOutbound({ ...dto, technicianId: nonExistentId })).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw BadRequestException if target employee is not a TECHNICIAN', async () => {
      await expect(service.issueOutbound({ ...dto, technicianId: mockUserId })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw ConflictException if target technician is ON_LEAVE or INACTIVE', async () => {
      await expect(
        service.issueOutbound({ ...dto, technicianId: mockOnLeaveTechId }),
      ).rejects.toThrow(ConflictException);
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
      const result = await service.receiveReturn(dto);

      expect(result.inventory.quantity).toBe(110);
      expect(result.movement).toMatchObject({
        movementType: 'RETURN_TECHNICIAN',
        quantity: 10,
      });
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
      const result = await service.transferStock(dto);

      expect(result.sourceInventory.quantity).toBe(60);
      expect(result.destInventory.quantity).toBe(40);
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
      await expect(
        service.transferStock({ ...dto, toWarehouseId: mockInactiveWarehouseId }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if source warehouse has insufficient stock', async () => {
      await expect(service.transferStock({ ...dto, quantity: 200 })).rejects.toThrow(
        BadRequestException,
      );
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
      const result = await service.adjustStock(dto);

      expect(result.inventory.quantity).toBe(95);
      expect(result.movement).toMatchObject({
        movementType: 'ADJUSTMENT',
        quantity: -5,
        notes: 'Damaged 5 units during inspection',
      });
    });
  });

  describe('findAllStock', () => {
    it('should return paginated stock levels', async () => {
      const query: QueryInventoryDto = { limit: 10, offset: 0 };
      const result = await service.findAllStock(query);

      expect(result.total).toBe(1);
      expect(result.items[0].quantity).toBe(100);
    });
  });

  describe('findMovements and findMovementById', () => {
    it('should return paginated movements and movement by id', async () => {
      const { movement } = await service.receiveInbound({
        warehouseId: mockWarehouseId,
        productId: mockProductId,
        quantity: 5,
        supplierName: 'Supplier',
        responsibleUserId: mockUserId,
      });

      const query: QueryStockMovementsDto = { limit: 10, offset: 0 };
      const list = await service.findMovements(query);
      expect(list.total).toBe(1);

      const found = await service.findMovementById(movement.id);
      expect(found.id).toBe(movement.id);
      expect(found.responsibleUserName).toBe('Admin User');
    });

    it('should throw NotFoundException if movement does not exist', async () => {
      await expect(service.findMovementById(nonExistentId)).rejects.toThrow(NotFoundException);
    });
  });

  describe('Protection of serialized SKUs against quantity-only writes', () => {
    it('rejects receiveInbound on serialized SKU with 400 Bad Request', async () => {
      await expect(
        service.receiveInbound({
          warehouseId: mockWarehouseId,
          productId: mockRouterProductId,
          quantity: 10,
          supplierName: 'Huawei',
          responsibleUserId: mockUserId,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects issueOutbound on serialized SKU with 400 Bad Request', async () => {
      await expect(
        service.issueOutbound({
          warehouseId: mockWarehouseId,
          productId: mockRouterProductId,
          quantity: 2,
          technicianId: mockTechId,
          responsibleUserId: mockUserId,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects receiveReturn on serialized SKU with 400 Bad Request', async () => {
      await expect(
        service.receiveReturn({
          warehouseId: mockWarehouseId,
          productId: mockRouterProductId,
          quantity: 1,
          technicianId: mockTechId,
          responsibleUserId: mockUserId,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects transferStock on serialized SKU with 400 Bad Request', async () => {
      await expect(
        service.transferStock({
          fromWarehouseId: mockWarehouseId,
          toWarehouseId: mockDestWarehouseId,
          productId: mockRouterProductId,
          quantity: 3,
          responsibleUserId: mockUserId,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects adjustStock on serialized SKU with 400 Bad Request', async () => {
      await expect(
        service.adjustStock({
          warehouseId: mockWarehouseId,
          productId: mockRouterProductId,
          newQuantity: 0,
          notes: 'Attempted generic zero stock adjustment',
          responsibleUserId: mockUserId,
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('Protection of deactivated products against stock-creating writes', () => {
    it('rejects receiveInbound on deactivated product with BadRequestException', async () => {
      await expect(
        service.receiveInbound({
          warehouseId: mockWarehouseId,
          productId: mockInactiveProductId,
          quantity: 10,
          supplierName: 'El-Sewedy',
          responsibleUserId: mockUserId,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects receiveReturn on deactivated product with BadRequestException', async () => {
      await expect(
        service.receiveReturn({
          warehouseId: mockWarehouseId,
          productId: mockInactiveProductId,
          quantity: 5,
          technicianId: mockTechId,
          responsibleUserId: mockUserId,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects upward adjustStock on deactivated product with BadRequestException', async () => {
      await db.insert(schema.warehouseInventory).values({
        warehouseId: mockWarehouseId,
        productId: mockInactiveProductId,
        quantity: 10,
      });

      await expect(
        service.adjustStock({
          warehouseId: mockWarehouseId,
          productId: mockInactiveProductId,
          newQuantity: 25,
          notes: 'Trying to increase stock on deactivated product',
          responsibleUserId: mockUserId,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('allows downward adjustStock cleanup on deactivated product', async () => {
      await db.insert(schema.warehouseInventory).values({
        warehouseId: mockWarehouseId,
        productId: mockInactiveProductId,
        quantity: 10,
      });

      const result = await service.adjustStock({
        warehouseId: mockWarehouseId,
        productId: mockInactiveProductId,
        newQuantity: 0,
        notes: 'Cleaning up legacy stock before archival',
        responsibleUserId: mockUserId,
      });

      expect(result.inventory.quantity).toBe(0);
    });
  });
});
