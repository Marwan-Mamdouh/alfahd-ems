import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { randomUUID } from 'node:crypto';
import { alias } from 'drizzle-orm/pg-core';
import { and, count, desc, eq, exists, ilike, isNull, or, sql, type SQL } from 'drizzle-orm';
import { DRIZZLE, type Db, type DbOrTx } from '../../database/database.module.js';
import * as schema from '../../database/schema/index.js';
import {
  ALLOWED_ROUTER_TRANSITIONS,
  Role,
  type RouterPhysicalCondition,
  type RouterDto,
  type RouterAssignmentDto,
  type RouterConditionHistoryDto,
  type RouterStatusHistoryDto,
  type RouterReportQueryDto,
} from '@alfahd/types';
import type { JwtUser } from '../../auth/strategies/jwt.strategy.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { applyStockDeltaLocked } from '../inventory/stock-delta.js';
import { CustomersService } from '../customers/customers.service.js';
import { UsersService } from '../../users/users.service.js';
import { reportRetentionOptions } from '../../jobs/report-retention.js';
import type {
  CreateRouterDto,
  AssignRouterDto,
  UpdateRouterConditionDto,
  TransitionRouterDto,
  RouterQueryDto,
} from './dto/index.js';

export { ALLOWED_ROUTER_TRANSITIONS };

function normalizeOptionalName(name: string | null | undefined): string | null {
  return name?.trim() || null;
}

interface CustodySnapshot {
  holderType: schema.RouterAssignment['holderType'];
  warehouseId: string | null;
  technicianId: string | null;
  customerId: string | null;
  warehouseName?: string | null;
  technicianName?: string | null;
  customerName?: string | null;
}

interface RouterDetailWithCustodyRow {
  router: schema.Router;
  product: {
    id: string;
    name: string;
    sku: string;
    model: string;
  };
  warehouse: {
    id: string;
    name: string;
  } | null;
  custody: {
    id: string | null;
    holderType: schema.RouterAssignment['holderType'] | null;
    warehouseId: string | null;
    technicianId: string | null;
    customerId: string | null;
    warehouseName: string | null;
    technicianName: string | null;
    customerName: string | null;
  } | null;
}

@Injectable()
export class RoutersService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly inventoryService: InventoryService,
    private readonly usersService: UsersService,
    private readonly customersService: CustomersService,
    @InjectQueue('reports') private readonly reportsQueue: Queue,
  ) {}

  private buildRouterDetailWithCustodyQuery(client: DbOrTx) {
    const custodyWarehouse = alias(schema.warehouses, 'custody_warehouse');
    const custodyTechnician = alias(schema.users, 'custody_technician');

    return client
      .select({
        router: schema.routers,
        product: {
          id: schema.products.id,
          name: schema.products.name,
          sku: schema.products.sku,
          model: schema.products.model,
        },
        warehouse: {
          id: schema.warehouses.id,
          name: schema.warehouses.name,
        },
        custody: {
          id: schema.routerAssignments.id,
          holderType: schema.routerAssignments.holderType,
          warehouseId: schema.routerAssignments.warehouseId,
          technicianId: schema.routerAssignments.technicianId,
          customerId: schema.routerAssignments.customerId,
          warehouseName: custodyWarehouse.name,
          technicianName: custodyTechnician.name,
          customerName: schema.customers.name,
        },
      })
      .from(schema.routers)
      .innerJoin(schema.products, eq(schema.routers.productId, schema.products.id))
      .leftJoin(schema.warehouses, eq(schema.routers.warehouseId, schema.warehouses.id))
      .leftJoin(
        schema.routerAssignments,
        and(
          eq(schema.routerAssignments.routerId, schema.routers.id),
          isNull(schema.routerAssignments.releasedAt),
        ),
      )
      .leftJoin(custodyWarehouse, eq(schema.routerAssignments.warehouseId, custodyWarehouse.id))
      .leftJoin(custodyTechnician, eq(schema.routerAssignments.technicianId, custodyTechnician.id))
      .leftJoin(schema.customers, eq(schema.routerAssignments.customerId, schema.customers.id));
  }

  private mapJoinedRowToDto(row: RouterDetailWithCustodyRow): RouterDto {
    const custody: CustodySnapshot | null =
      row.custody?.id && row.custody.holderType
        ? {
            holderType: row.custody.holderType,
            warehouseId: row.custody.warehouseId,
            technicianId: row.custody.technicianId,
            customerId: row.custody.customerId,
            warehouseName: row.custody.warehouseName,
            technicianName: row.custody.technicianName,
            customerName: row.custody.customerName,
          }
        : null;

    return this.mapToDto(
      {
        ...row.router,
        product: row.product,
        warehouse: row.warehouse?.id ? row.warehouse : null,
      },
      custody,
    );
  }

  private async findRouterDetailById(
    id: string,
    client: DbOrTx = this.db,
  ): Promise<RouterDetailWithCustodyRow | null> {
    const [row] = await this.buildRouterDetailWithCustodyQuery(client)
      .where(eq(schema.routers.id, id))
      .limit(1);

    return row ?? null;
  }

  private async findRouterByIdForUpdate(id: string, tx: DbOrTx): Promise<schema.Router | null> {
    const [row] = await tx
      .select()
      .from(schema.routers)
      .where(eq(schema.routers.id, id))
      .for('update')
      .limit(1);

    return row ?? null;
  }

  private async findProductByIdForUpdate(id: string, tx: DbOrTx): Promise<schema.Product | null> {
    // NO KEY UPDATE serializes classification writers without conflicting with
    // foreign-key key-share locks taken by router and inventory writes.
    const [row] = await tx
      .select()
      .from(schema.products)
      .where(eq(schema.products.id, id))
      .for('no key update')
      .limit(1);

    return row ?? null;
  }

  private async findWarehouseByIdForUpdate(
    id: string,
    tx: DbOrTx,
  ): Promise<schema.Warehouse | null> {
    const [row] = await tx
      .select()
      .from(schema.warehouses)
      .where(eq(schema.warehouses.id, id))
      .for('update')
      .limit(1);

    return row ?? null;
  }

  private async releaseActiveAssignment(routerId: string, tx: DbOrTx): Promise<void> {
    await tx
      .update(schema.routerAssignments)
      .set({ releasedAt: new Date() })
      .where(
        and(
          eq(schema.routerAssignments.routerId, routerId),
          isNull(schema.routerAssignments.releasedAt),
        ),
      );
  }

  private async ensureRouterExists(id: string, client: DbOrTx = this.db): Promise<void> {
    const [row] = await client
      .select({ id: schema.routers.id })
      .from(schema.routers)
      .where(eq(schema.routers.id, id))
      .limit(1);

    if (!row) {
      throw new NotFoundException(`Router with ID "${id}" was not found`);
    }
  }

  async create(
    dto: CreateRouterDto,
    responsibleUserId: string,
    externalTx?: DbOrTx,
  ): Promise<RouterDto> {
    const trimmedSerial = dto.serialNumber.trim();

    const precheckClient = externalTx ?? this.db;
    const [existing] = await precheckClient
      .select({ id: schema.routers.id })
      .from(schema.routers)
      .where(eq(schema.routers.serialNumber, trimmedSerial))
      .limit(1);
    if (existing) {
      throw new ConflictException(`Router with serial number "${trimmedSerial}" already exists`);
    }

    const condition: RouterPhysicalCondition = dto.physicalCondition ?? 'SERVICEABLE';

    const run = async (tx: DbOrTx) => {
      // Product lock precedes warehouse locks, matching generic inventory writes.
      const product = await this.findProductByIdForUpdate(dto.productId, tx);
      if (!product) {
        throw new NotFoundException(`Product with ID "${dto.productId}" was not found`);
      }
      if (!product.isActive) {
        throw new BadRequestException(
          'Cannot onboard or receive routers for a deactivated product',
        );
      }
      if (!product.isSerialized) {
        await tx
          .update(schema.products)
          .set({ isSerialized: true, updatedAt: new Date() })
          .where(eq(schema.products.id, dto.productId));
      }

      // Lock warehouse row to serialize concurrent placement/deactivation
      const warehouse = await this.findWarehouseByIdForUpdate(dto.warehouseId, tx);
      if (!warehouse) {
        throw new NotFoundException(`Warehouse with ID "${dto.warehouseId}" was not found`);
      }
      if (!warehouse.isActive) {
        throw new BadRequestException(
          'Cannot place or register routers in a deactivated warehouse',
        );
      }

      // 1. If registering existing stock (!isNewReceipt), enforce audited registration capacity
      if (!dto.isNewReceipt) {
        // Lock inventory row to serialize concurrent onboarding and prevent over-registration
        const [inventory] = await tx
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

        const currentStock = inventory?.quantity ?? 0;

        if (currentStock <= 0) {
          throw new ConflictException(
            `Cannot onboard router into existing stock: warehouse "${warehouse.name}" has 0 recorded stock for product "${product.name}". Use a new receipt (isNewReceipt: true) to receive new inventory.`,
          );
        }

        const [{ total: registeredTotal }] = await tx
          .select({ total: count() })
          .from(schema.routers)
          .where(
            and(
              eq(schema.routers.warehouseId, dto.warehouseId),
              eq(schema.routers.productId, dto.productId),
              eq(schema.routers.status, 'AVAILABLE'),
              eq(schema.routers.physicalCondition, 'SERVICEABLE'),
            ),
          );

        const availableCapacity = currentStock - Number(registeredTotal);
        if (availableCapacity <= 0) {
          throw new ConflictException(
            `Cannot onboard router into existing stock: all ${currentStock} recorded units for product "${product.name}" in warehouse "${warehouse.name}" already have registered serial numbers.`,
          );
        }
      }

      // 2. Insert Router row
      const [router] = await tx
        .insert(schema.routers)
        .values({
          serialNumber: trimmedSerial,
          productId: dto.productId,
          warehouseId: dto.warehouseId,
          status: 'AVAILABLE',
          physicalCondition: condition,
          notes: dto.notes,
        })
        .returning();

      // 3. Initial custody row (WAREHOUSE) only if in serviceable warehouse state
      let initialAssignment: schema.RouterAssignment | null = null;
      if (condition === 'SERVICEABLE') {
        const [createdAssignment] = await tx
          .insert(schema.routerAssignments)
          .values({
            routerId: router.id,
            holderType: 'WAREHOUSE',
            warehouseId: dto.warehouseId,
            assignedBy: responsibleUserId,
            notes: dto.isNewReceipt
              ? 'New inbound shipment receipt'
              : 'Existing stock serial onboarding',
          })
          .returning();
        initialAssignment = createdAssignment;
      }

      // 4. Handle stock delta:
      // Case A: New inbound receipt of serviceable router -> +1 stock
      if (dto.isNewReceipt && condition === 'SERVICEABLE') {
        await this.inventoryService.applyStockDelta(
          {
            warehouseId: dto.warehouseId,
            productId: dto.productId,
            movementType: 'INBOUND_SUPPLIER',
            quantity: 1,
            responsibleUserId,
            notes: `Router receipt serial ${trimmedSerial}`,
          },
          1,
          tx,
        );
      }

      // Case B: Damaged opening unit reconciliation -> -1 stock (with explicit audit evidence)
      if (!dto.isNewReceipt && condition !== 'SERVICEABLE') {
        await this.inventoryService.applyStockDelta(
          {
            warehouseId: dto.warehouseId,
            productId: dto.productId,
            movementType: 'ADJUSTMENT',
            quantity: 1,
            responsibleUserId,
            notes: `Explicit reconciliation: opening stock unit registered as ${condition} (serial: ${trimmedSerial})`,
          },
          -1,
          tx,
        );

        await tx.insert(schema.routerConditionHistory).values({
          routerId: router.id,
          fromCondition: 'SERVICEABLE',
          toCondition: condition,
          fromWarehouseId: dto.warehouseId,
          toWarehouseId: dto.warehouseId,
          externalLocation: null,
          reason:
            dto.notes ?? `Initial onboarding inspection identified opening unit as ${condition}`,
          changedBy: responsibleUserId,
        });
      }

      return this.mapToDto(
        {
          ...router,
          product: {
            id: product.id,
            name: product.name,
            sku: product.sku,
            model: product.model ?? '',
          },
          warehouse: {
            id: warehouse.id,
            name: warehouse.name,
          },
        },
        initialAssignment ? { ...initialAssignment, warehouseName: warehouse.name } : null,
      );
    };

    try {
      return await (externalTx ? run(externalTx) : this.db.transaction(run));
    } catch (err: unknown) {
      const dbError = err as {
        code?: string;
        constraint?: string;
        cause?: { code?: string; constraint?: string };
      };
      const constraint = dbError?.constraint ?? dbError?.cause?.constraint;
      if (constraint === 'routers_serial_number_unique') {
        throw new ConflictException(
          `A router with serial number "${trimmedSerial}" already exists`,
        );
      }
      throw err;
    }
  }

  async findById(id: string): Promise<RouterDto> {
    const row = await this.findRouterDetailById(id);
    if (!row) {
      throw new NotFoundException(`Router with ID "${id}" was not found`);
    }
    return this.mapJoinedRowToDto(row);
  }

  async findAll(
    query: RouterQueryDto,
    currentUser?: JwtUser,
  ): Promise<{ items: RouterDto[]; total: number }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    const conditions: (SQL | undefined)[] = [];

    if (currentUser?.role === Role.TECHNICIAN) {
      conditions.push(
        exists(
          this.db
            .select({ id: sql`1` })
            .from(schema.routerAssignments)
            .where(
              and(
                eq(schema.routerAssignments.routerId, schema.routers.id),
                isNull(schema.routerAssignments.releasedAt),
                eq(schema.routerAssignments.holderType, 'TECHNICIAN'),
                eq(schema.routerAssignments.technicianId, currentUser.userId),
              ),
            ),
        ),
      );
    }

    if (query.status) {
      conditions.push(eq(schema.routers.status, query.status));
    }
    if (query.physicalCondition) {
      conditions.push(eq(schema.routers.physicalCondition, query.physicalCondition));
    }
    if (query.warehouseId) {
      conditions.push(eq(schema.routers.warehouseId, query.warehouseId));
    }
    if (query.productId) {
      conditions.push(eq(schema.routers.productId, query.productId));
    }
    if (query.search) {
      const s = `%${query.search.trim()}%`;
      conditions.push(
        or(
          ilike(schema.routers.serialNumber, s),
          ilike(schema.routers.notes, s),
          ilike(schema.routers.externalLocation, s),
        ),
      );
    }

    const whereClause = conditions.length ? and(...conditions) : undefined;

    const [rows, [{ total }]] = await Promise.all([
      this.buildRouterDetailWithCustodyQuery(this.db)
        .where(whereClause)
        .orderBy(desc(schema.routers.createdAt))
        .limit(limit)
        .offset(offset),
      this.db.select({ total: count() }).from(schema.routers).where(whereClause),
    ]);

    return {
      items: rows.map((row) => this.mapJoinedRowToDto(row)),
      total: Number(total),
    };
  }

  async assign(
    id: string,
    dto: AssignRouterDto,
    responsibleUserId: string,
    externalTx?: DbOrTx,
  ): Promise<RouterDto> {
    const run = async (tx: DbOrTx) => {
      // 1. Lock router row first to serialize competing assignments
      const router = await this.findRouterByIdForUpdate(id, tx);
      if (!router) {
        throw new NotFoundException(`Router with ID "${id}" was not found`);
      }

      // 2. Validate state inside the protected operation
      if (
        router.status !== 'AVAILABLE' ||
        router.physicalCondition !== 'SERVICEABLE' ||
        !router.warehouseId
      ) {
        throw new ConflictException(
          `Router ${router.serialNumber} is not available for assignment (Status: ${router.status}, Condition: ${router.physicalCondition})`,
        );
      }

      const warehouseId = router.warehouseId;

      // Lock warehouse row to serialize against warehouse deactivation
      await this.findWarehouseByIdForUpdate(warehouseId, tx);

      // Verify target technician exists, has role TECHNICIAN, and is in ACTIVE status
      const technician = await this.usersService.ensureActiveTechnician(
        dto.technicianId,
        tx,
        'assign router',
      );

      // 3. Release active warehouse custody
      await this.releaseActiveAssignment(id, tx);

      // 4. Open technician custody
      const [assignment] = await tx
        .insert(schema.routerAssignments)
        .values({
          routerId: id,
          holderType: 'TECHNICIAN',
          technicianId: dto.technicianId,
          assignedBy: responsibleUserId,
          notes: dto.notes ?? 'Assigned to technician',
        })
        .returning();

      // 5. Update router status
      const [updatedRouter] = await tx
        .update(schema.routers)
        .set({
          status: 'ASSIGNED_TO_TECHNICIAN',
          warehouseId: null,
          externalLocation: null,
          updatedAt: new Date(),
        })
        .where(eq(schema.routers.id, id))
        .returning();

      // 6. Decrement usable warehouse quantity with atomic delta
      await this.inventoryService.applyStockDelta(
        {
          warehouseId,
          productId: router.productId,
          movementType: 'OUTBOUND_TECHNICIAN',
          quantity: 1,
          technicianId: dto.technicianId,
          responsibleUserId,
          notes: `Router assignment serial ${router.serialNumber}`,
        },
        -1,
        tx,
      );

      return this.mapToDto(updatedRouter, {
        ...assignment,
        technicianName: normalizeOptionalName(technician?.name),
      });
    };

    return externalTx ? run(externalTx) : this.db.transaction(run);
  }

  async transition(
    id: string,
    dto: TransitionRouterDto,
    responsibleUserId: string,
    externalTx?: DbOrTx,
  ): Promise<RouterDto> {
    if (!dto.reason || typeof dto.reason !== 'string' || dto.reason.trim().length === 0) {
      throw new BadRequestException('A non-empty reason is required for lifecycle transitions');
    }
    const trimmedReason = dto.reason.trim();

    const run = async (tx: DbOrTx) => {
      const router = await this.findRouterByIdForUpdate(id, tx);
      if (!router) {
        throw new NotFoundException(`Router with ID "${id}" was not found`);
      }

      // Check transition whitelist
      const allowed = ALLOWED_ROUTER_TRANSITIONS[router.status];
      if (!allowed.includes(dto.status)) {
        throw new BadRequestException(
          `Invalid status transition from "${router.status}" to "${dto.status}". Allowed transitions: ${allowed.join(', ') || 'None (Terminal)'}`,
        );
      }

      // Handle custody & stock based on destination
      let newWarehouseId: string | null = router.warehouseId;

      if (dto.status === 'ASSIGNED_TO_TECHNICIAN') {
        throw new BadRequestException(
          'Use POST /routers/:id/assign to assign routers to technicians',
        );
      }

      if (
        dto.status === 'LOST' ||
        dto.status === 'DECOMMISSIONED' ||
        dto.status === 'DAMAGED' ||
        dto.status === 'UNDER_REPAIR'
      ) {
        // Custody is closed and remains empty
        await this.releaseActiveAssignment(id, tx);
      } else if (dto.status === 'INSTALLED_AT_CUSTOMER') {
        const customerId = dto.customerId?.trim();
        if (!customerId) {
          throw new BadRequestException(
            'A valid customerId is required when transitioning a router to INSTALLED_AT_CUSTOMER',
          );
        }

        if (router.physicalCondition !== 'SERVICEABLE') {
          throw new ConflictException({
            code: 'ROUTER_NOT_SERVICEABLE',
            message: `Router ${router.serialNumber} cannot be installed because its physical condition is ${router.physicalCondition}`,
          });
        }

        // Application-level customer check (no DB FK on router_assignments.customer_id until M4a).
        await this.customersService.findById(customerId, tx);

        const [openAssignment] = await tx
          .select()
          .from(schema.routerAssignments)
          .where(
            and(
              eq(schema.routerAssignments.routerId, id),
              isNull(schema.routerAssignments.releasedAt),
            ),
          )
          .limit(1);

        if (
          !openAssignment ||
          openAssignment.holderType !== 'TECHNICIAN' ||
          !openAssignment.technicianId
        ) {
          throw new ConflictException({
            code: 'ROUTER_CUSTODY_MISMATCH',
            message: `Router ${router.serialNumber} does not have active technician custody`,
          });
        }

        if (dto.expectedTechnicianId && openAssignment.technicianId !== dto.expectedTechnicianId) {
          throw new ConflictException({
            code: 'ROUTER_CUSTODY_MISMATCH',
            message: `Router ${router.serialNumber} is not held by the expected technician`,
          });
        }

        await this.releaseActiveAssignment(id, tx);
        await tx.insert(schema.routerAssignments).values({
          routerId: id,
          holderType: 'CUSTOMER',
          warehouseId: null,
          technicianId: null,
          customerId,
          assignedBy: responsibleUserId,
          notes: dto.notes ?? trimmedReason,
        });
        newWarehouseId = null;
      } else if (dto.status === 'RETURNED') {
        if (router.status === 'INSTALLED_AT_CUSTOMER' && !dto.targetWarehouseId) {
          throw new BadRequestException(
            'A target warehouse ID is required when returning a router from customer installation',
          );
        }

        // Close technician or customer custody
        await this.releaseActiveAssignment(id, tx);
        if (dto.targetWarehouseId) {
          newWarehouseId = dto.targetWarehouseId;
        }

        // Validate and lock destination warehouse
        if (newWarehouseId) {
          const targetWh = await this.findWarehouseByIdForUpdate(newWarehouseId, tx);
          if (!targetWh) {
            throw new NotFoundException(`Warehouse with ID "${newWarehouseId}" was not found`);
          }
          if (!targetWh.isActive) {
            throw new BadRequestException('Cannot return router to a deactivated warehouse');
          }
        }
      } else if (dto.status === 'AVAILABLE') {
        // Returned router inspected and marked AVAILABLE
        if (dto.targetWarehouseId) newWarehouseId = dto.targetWarehouseId;
        if (!newWarehouseId) {
          throw new BadRequestException(
            'A target warehouse ID is required when making a router AVAILABLE',
          );
        }

        // Lock product before warehouse to match create/inventory lock ordering
        const product = await this.findProductByIdForUpdate(router.productId, tx);
        if (product && !product.isActive) {
          throw new BadRequestException(
            'Cannot return a router to available stock for a deactivated product; reactivate the product first',
          );
        }

        // Validate and lock destination warehouse
        const targetWh = await this.findWarehouseByIdForUpdate(newWarehouseId, tx);
        if (!targetWh) {
          throw new NotFoundException(`Warehouse with ID "${newWarehouseId}" was not found`);
        }
        if (!targetWh.isActive) {
          throw new BadRequestException('Cannot place router in a deactivated warehouse');
        }

        // Unserviceable routers have neither usable stock nor warehouse custody.
        if (router.physicalCondition === 'SERVICEABLE') {
          await tx.insert(schema.routerAssignments).values({
            routerId: id,
            holderType: 'WAREHOUSE',
            warehouseId: newWarehouseId,
            assignedBy: responsibleUserId,
            notes: dto.notes ?? 'Router returned and verified available',
          });

          // Add back to usable stock if condition is serviceable
          await this.inventoryService.applyStockDelta(
            {
              warehouseId: newWarehouseId,
              productId: router.productId,
              movementType: 'RETURN_TECHNICIAN',
              quantity: 1,
              responsibleUserId,
              notes: `Router returned to inventory: ${router.serialNumber}`,
            },
            1,
            tx,
          );
        }
      }

      await tx
        .update(schema.routers)
        .set({
          status: dto.status,
          warehouseId: newWarehouseId,
          ...(dto.status === 'INSTALLED_AT_CUSTOMER' ? { externalLocation: null } : {}),
          notes: dto.notes ?? router.notes,
          updatedAt: new Date(),
        })
        .where(eq(schema.routers.id, id));

      // Record lifecycle status transition audit trail atomically
      await tx.insert(schema.routerStatusHistory).values({
        routerId: id,
        fromStatus: router.status,
        toStatus: dto.status,
        reason: trimmedReason,
        changedBy: responsibleUserId,
      });

      const detail = await this.findRouterDetailById(id, tx);
      return this.mapJoinedRowToDto(detail!);
    };

    return externalTx ? run(externalTx) : this.db.transaction(run);
  }

  async updateCondition(
    id: string,
    dto: UpdateRouterConditionDto,
    responsibleUserId: string,
    externalTx?: DbOrTx,
  ): Promise<RouterDto> {
    const run = async (tx: DbOrTx) => {
      const router = await this.findRouterByIdForUpdate(id, tx);
      if (!router) {
        throw new NotFoundException(`Router with ID "${id}" was not found`);
      }

      if (router.status === 'LOST' || router.status === 'DECOMMISSIONED') {
        throw new BadRequestException(
          `Cannot update condition or location of a router with terminal status "${router.status}"`,
        );
      }

      // Explicit location resolution:
      // 1. External placement clears warehouse placement.
      // 2. Explicit warehouse target moves router to that warehouse and clears externalLocation.
      // 3. Otherwise, retain existing placement.
      let newWarehouseId: string | null = router.warehouseId;
      let newExternalLocation: string | null = router.externalLocation;

      if (
        dto.externalLocation !== undefined &&
        dto.externalLocation !== null &&
        dto.externalLocation.trim() !== ''
      ) {
        newWarehouseId = null;
        newExternalLocation = dto.externalLocation.trim();
      } else if (dto.warehouseId !== undefined) {
        newWarehouseId = dto.warehouseId;
        newExternalLocation = null;
      }

      // Usable contribution rule (Contract §5.1):
      // A serialized router contributes exactly one usable unit to warehouse W iff:
      // 1. Lifecycle is AVAILABLE
      // 2. Physical condition is SERVICEABLE
      // 3. Physical location is warehouse W
      // All other states contribute zero.
      const oldUsableWarehouseId: string | null =
        router.status === 'AVAILABLE' &&
        router.physicalCondition === 'SERVICEABLE' &&
        Boolean(router.warehouseId)
          ? router.warehouseId
          : null;

      const newUsableWarehouseId: string | null =
        router.status === 'AVAILABLE' &&
        dto.physicalCondition === 'SERVICEABLE' &&
        Boolean(newWarehouseId)
          ? newWarehouseId
          : null;

      // Lock product before warehouses when restoring serviceability into usable stock
      if (!oldUsableWarehouseId && newUsableWarehouseId) {
        const product = await this.findProductByIdForUpdate(router.productId, tx);
        if (product && !product.isActive) {
          throw new BadRequestException(
            'Cannot restore a router to serviceable warehouse stock for a deactivated product; reactivate the product first',
          );
        }
      }

      // Lock all involved warehouses in deterministic sorted UUID order to prevent deadlocks
      const warehouseIdsToLock = Array.from(
        new Set([router.warehouseId, newWarehouseId].filter(Boolean) as string[]),
      ).sort();

      for (const whId of warehouseIdsToLock) {
        const wh = await this.findWarehouseByIdForUpdate(whId, tx);
        if (!wh) {
          throw new NotFoundException(`Warehouse with ID "${whId}" was not found`);
        }
        if (whId === newWarehouseId && !wh.isActive) {
          throw new BadRequestException('Cannot place router in a deactivated warehouse');
        }
      }

      // Record condition and location audit history
      await tx.insert(schema.routerConditionHistory).values({
        routerId: id,
        fromCondition: router.physicalCondition,
        toCondition: dto.physicalCondition,
        fromWarehouseId: router.warehouseId,
        toWarehouseId: newWarehouseId,
        externalLocation: newExternalLocation,
        reason: dto.reason,
        changedBy: responsibleUserId,
      });

      // Apply deltas and custody changes atomically using sorted warehouse locks already held
      if (oldUsableWarehouseId !== newUsableWarehouseId) {
        // Case 1: Inter-warehouse move between eligible warehouses (A -> B)
        if (oldUsableWarehouseId && newUsableWarehouseId) {
          await applyStockDeltaLocked(
            {
              warehouseId: oldUsableWarehouseId,
              productId: router.productId,
              movementType: 'TRANSFER_WAREHOUSE',
              quantity: 1,
              responsibleUserId,
              notes: `Inter-warehouse transfer: ${router.serialNumber} (${dto.reason})`,
            },
            -1,
            tx,
          );

          await applyStockDeltaLocked(
            {
              warehouseId: newUsableWarehouseId,
              productId: router.productId,
              movementType: 'TRANSFER_WAREHOUSE',
              quantity: 1,
              responsibleUserId,
              notes: `Inter-warehouse transfer: ${router.serialNumber} (${dto.reason})`,
            },
            1,
            tx,
          );

          // Move custody once: release old warehouse assignment, open new warehouse assignment
          await this.releaseActiveAssignment(id, tx);
          await tx.insert(schema.routerAssignments).values({
            routerId: id,
            holderType: 'WAREHOUSE',
            warehouseId: newUsableWarehouseId,
            assignedBy: responsibleUserId,
            notes: dto.reason ?? 'Transferred to warehouse custody',
          });
        }
        // Case 2: Usable contribution removed (SERVICEABLE -> DAMAGED or UNDER_REPAIR, or sent external)
        else if (oldUsableWarehouseId && !newUsableWarehouseId) {
          await applyStockDeltaLocked(
            {
              warehouseId: oldUsableWarehouseId,
              productId: router.productId,
              movementType: 'ADJUSTMENT',
              quantity: 1,
              responsibleUserId,
              notes: `Router no longer usable (${dto.physicalCondition}): ${router.serialNumber} (${dto.reason})`,
            },
            -1,
            tx,
          );

          // Close active custody; custody becomes empty
          await this.releaseActiveAssignment(id, tx);
        }
        // Case 3: Restoring serviceability into warehouse stock (DAMAGED / UNDER_REPAIR -> SERVICEABLE)
        else if (!oldUsableWarehouseId && newUsableWarehouseId) {
          await applyStockDeltaLocked(
            {
              warehouseId: newUsableWarehouseId,
              productId: router.productId,
              movementType: 'ADJUSTMENT',
              quantity: 1,
              responsibleUserId,
              notes: `Router restored to serviceable stock: ${router.serialNumber} (${dto.reason})`,
            },
            1,
            tx,
          );

          // Restore warehouse custody
          await tx.insert(schema.routerAssignments).values({
            routerId: id,
            holderType: 'WAREHOUSE',
            warehouseId: newUsableWarehouseId,
            assignedBy: responsibleUserId,
            notes: dto.reason ?? 'Restored to warehouse custody',
          });
        }
      } else {
        // If neither was usable, but router is sent to external repair, ensure active custody is closed
        if (!newUsableWarehouseId && dto.externalLocation) {
          await this.releaseActiveAssignment(id, tx);
        }
      }

      await tx
        .update(schema.routers)
        .set({
          physicalCondition: dto.physicalCondition,
          warehouseId: newWarehouseId,
          externalLocation: newExternalLocation,
          updatedAt: new Date(),
        })
        .where(eq(schema.routers.id, id));

      const detail = await this.findRouterDetailById(id, tx);
      return this.mapJoinedRowToDto(detail!);
    };

    return externalTx ? run(externalTx) : this.db.transaction(run);
  }

  async getAssignments(routerId: string): Promise<RouterAssignmentDto[]> {
    await this.ensureRouterExists(routerId);

    const technicianUser = alias(schema.users, 'assignment_technician_history');
    const assignedByUser = alias(schema.users, 'assignment_actor_history');

    const rows = await this.db
      .select({
        assignment: schema.routerAssignments,
        warehouseName: schema.warehouses.name,
        technicianName: technicianUser.name,
        assignedByName: assignedByUser.name,
      })
      .from(schema.routerAssignments)
      .leftJoin(schema.warehouses, eq(schema.routerAssignments.warehouseId, schema.warehouses.id))
      .leftJoin(technicianUser, eq(schema.routerAssignments.technicianId, technicianUser.id))
      .leftJoin(assignedByUser, eq(schema.routerAssignments.assignedBy, assignedByUser.id))
      .where(eq(schema.routerAssignments.routerId, routerId))
      .orderBy(desc(schema.routerAssignments.assignedAt));

    return rows.map(({ assignment: a, warehouseName, technicianName, assignedByName }) => ({
      id: a.id,
      routerId: a.routerId,
      holderType: a.holderType,
      warehouseId: a.warehouseId,
      warehouseName: normalizeOptionalName(warehouseName),
      technicianId: a.technicianId,
      technicianName: normalizeOptionalName(technicianName),
      customerId: a.customerId,
      assignedAt: a.assignedAt.toISOString(),
      releasedAt: a.releasedAt ? a.releasedAt.toISOString() : null,
      assignedBy: a.assignedBy,
      assignedByName: normalizeOptionalName(assignedByName),
      notes: a.notes,
    }));
  }

  async getConditionHistory(routerId: string): Promise<RouterConditionHistoryDto[]> {
    await this.ensureRouterExists(routerId);

    const fromWarehouse = alias(schema.warehouses, 'from_warehouse');
    const toWarehouse = alias(schema.warehouses, 'to_warehouse');

    const rows = await this.db
      .select({
        history: schema.routerConditionHistory,
        fromWarehouseName: fromWarehouse.name,
        toWarehouseName: toWarehouse.name,
        changedByName: schema.users.name,
      })
      .from(schema.routerConditionHistory)
      .leftJoin(fromWarehouse, eq(schema.routerConditionHistory.fromWarehouseId, fromWarehouse.id))
      .leftJoin(toWarehouse, eq(schema.routerConditionHistory.toWarehouseId, toWarehouse.id))
      .leftJoin(schema.users, eq(schema.routerConditionHistory.changedBy, schema.users.id))
      .where(eq(schema.routerConditionHistory.routerId, routerId))
      .orderBy(desc(schema.routerConditionHistory.createdAt));

    return rows.map(({ history: h, fromWarehouseName, toWarehouseName, changedByName }) => ({
      id: h.id,
      routerId: h.routerId,
      fromCondition: h.fromCondition,
      toCondition: h.toCondition,
      fromWarehouseId: h.fromWarehouseId,
      fromWarehouseName: normalizeOptionalName(fromWarehouseName),
      toWarehouseId: h.toWarehouseId,
      toWarehouseName: normalizeOptionalName(toWarehouseName),
      externalLocation: h.externalLocation,
      reason: h.reason,
      changedBy: h.changedBy,
      changedByName: normalizeOptionalName(changedByName),
      createdAt: h.createdAt.toISOString(),
    }));
  }

  async getStatusHistory(routerId: string): Promise<RouterStatusHistoryDto[]> {
    await this.ensureRouterExists(routerId);

    const rows = await this.db
      .select({
        history: schema.routerStatusHistory,
        changedByName: schema.users.name,
      })
      .from(schema.routerStatusHistory)
      .leftJoin(schema.users, eq(schema.routerStatusHistory.changedBy, schema.users.id))
      .where(eq(schema.routerStatusHistory.routerId, routerId))
      .orderBy(desc(schema.routerStatusHistory.createdAt));

    return rows.map(({ history: h, changedByName }) => ({
      id: h.id,
      routerId: h.routerId,
      fromStatus: h.fromStatus,
      toStatus: h.toStatus,
      reason: h.reason,
      changedBy: h.changedBy,
      changedByName: normalizeOptionalName(changedByName),
      createdAt: h.createdAt.toISOString(),
    }));
  }

  async exportRouterReport(
    query: RouterReportQueryDto,
    requestedBy: string,
  ): Promise<{ jobId: string }> {
    const job = await this.reportsQueue.add(
      'router-inventory-summary',
      {
        type: 'ROUTER_INVENTORY_REPORT',
        params: query,
        requestedBy,
      },
      { jobId: randomUUID(), ...reportRetentionOptions },
    );

    return { jobId: String(job.id) };
  }

  private mapToDto(
    router: schema.Router & {
      product?: {
        id: string;
        name: string;
        sku: string;
        model: string;
      };
      warehouse?: {
        id: string;
        name: string;
      } | null;
    },
    custody: CustodySnapshot | null,
  ): RouterDto {
    let currentHolderName: string | null = null;
    if (custody?.holderType === 'TECHNICIAN') {
      currentHolderName = normalizeOptionalName(custody.technicianName);
    } else if (custody?.holderType === 'CUSTOMER') {
      currentHolderName = normalizeOptionalName(custody.customerName);
    } else if (custody?.holderType === 'WAREHOUSE') {
      currentHolderName =
        normalizeOptionalName(custody.warehouseName) ??
        (router.warehouse?.id === custody.warehouseId
          ? normalizeOptionalName(router.warehouse?.name)
          : null);
    }

    return {
      id: router.id,
      serialNumber: router.serialNumber,
      productId: router.productId,
      status: router.status,
      physicalCondition: router.physicalCondition,
      warehouseId: router.warehouseId,
      externalLocation: router.externalLocation,
      currentHolderType: custody?.holderType ?? null,
      currentHolderId: custody?.technicianId ?? custody?.customerId ?? custody?.warehouseId ?? null,
      currentHolderName,
      notes: router.notes,
      createdAt: router.createdAt.toISOString(),
      updatedAt: router.updatedAt.toISOString(),
      ...(router.product ? { product: router.product } : {}),
      ...(router.warehouse !== undefined ? { warehouse: router.warehouse } : {}),
    };
  }
}
