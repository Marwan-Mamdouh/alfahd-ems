import { Inject, Injectable } from '@nestjs/common';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { alias } from 'drizzle-orm/pg-core';
import { and, count, desc, eq, ilike, isNull, or, type SQL } from 'drizzle-orm';
import * as schema from '../../../database/schema/index.js';
import {
  routers,
  type Router,
  type NewRouter,
  type RouterAssignment,
  type NewRouterAssignment,
  type RouterConditionHistory,
  type NewRouterConditionHistory,
  type RouterStatusHistory,
  type NewRouterStatusHistory,
} from '../../../database/schema/index.js';
import { DRIZZLE } from '../../../database/database.module.js';
import { BaseRepository } from './base.repository.js';
import type { RouterStatus, RouterPhysicalCondition } from '@alfahd/types';

export interface RouterQueryParams {
  status?: RouterStatus;
  physicalCondition?: RouterPhysicalCondition;
  warehouseId?: string;
  productId?: string;
  search?: string;
  limit: number;
  offset: number;
}

export interface RouterWithDetails extends Router {
  product: {
    id: string;
    name: string;
    sku: string;
    model: string;
  };
  warehouse?: {
    id: string;
    name: string;
  } | null;
  activeAssignment?: RouterAssignment | null;
}

export interface RouterAssignmentWithDetails extends RouterAssignment {
  warehouseName: string | null;
  technicianName: string | null;
  assignedByName: string | null;
}

export interface RouterConditionHistoryWithDetails extends RouterConditionHistory {
  fromWarehouseName: string | null;
  toWarehouseName: string | null;
  changedByName: string | null;
}

export interface RouterStatusHistoryWithDetails extends RouterStatusHistory {
  changedByName: string | null;
}

export function normalizeOptionalName(name: string | null | undefined): string | null {
  return name?.trim() || null;
}

@Injectable()
export class RoutersRepository extends BaseRepository<
  Router,
  NewRouter,
  typeof routers,
  typeof schema
> {
  constructor(@Inject(DRIZZLE) protected override readonly db: NodePgDatabase<typeof schema>) {
    super(db, routers);
  }

  private getClient(tx?: NodePgDatabase<typeof schema>): NodePgDatabase<typeof schema> {
    return tx ?? this.db;
  }

  async findBySerialNumber(
    serialNumber: string,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<Router | undefined> {
    const client = this.getClient(tx);
    const [row] = await client
      .select()
      .from(schema.routers)
      .where(eq(schema.routers.serialNumber, serialNumber.trim()))
      .limit(1);

    return row;
  }

  private buildRouterDetailSelectQuery(client: NodePgDatabase<typeof schema>) {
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
      })
      .from(schema.routers)
      .innerJoin(schema.products, eq(schema.routers.productId, schema.products.id))
      .leftJoin(schema.warehouses, eq(schema.routers.warehouseId, schema.warehouses.id));
  }

  private mapRouterDetailRow(row: {
    router: Router;
    product: RouterWithDetails['product'];
    warehouse: { id: string; name: string } | null;
  }): RouterWithDetails {
    return {
      ...row.router,
      product: row.product,
      warehouse: row.warehouse?.id ? row.warehouse : null,
    };
  }

  override async findById(
    id: string,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<RouterWithDetails | null> {
    const client = this.getClient(tx);
    const [row] = await this.buildRouterDetailSelectQuery(client)
      .where(eq(schema.routers.id, id))
      .limit(1);

    return row ? this.mapRouterDetailRow(row) : null;
  }

  async findByIdForUpdate(id: string, tx: NodePgDatabase<typeof schema>): Promise<Router | null> {
    const [row] = await tx
      .select()
      .from(schema.routers)
      .where(eq(schema.routers.id, id))
      .limit(1)
      .for('update');

    return row ?? null;
  }

  async createRouter(data: NewRouter, tx?: NodePgDatabase<typeof schema>): Promise<Router> {
    const client = this.getClient(tx);
    const [row] = await client.insert(schema.routers).values(data).returning();
    return row;
  }

  async updateRouter(
    id: string,
    data: Partial<NewRouter>,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<Router | undefined> {
    const client = this.getClient(tx);
    const [row] = await client
      .update(schema.routers)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(schema.routers.id, id))
      .returning();

    return row;
  }

  async createAssignment(
    data: NewRouterAssignment,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<RouterAssignment> {
    const client = this.getClient(tx);
    const [row] = await client.insert(schema.routerAssignments).values(data).returning();
    return row;
  }

  private mapAssignmentRow(row: {
    assignment: RouterAssignment;
    warehouseName: string | null;
    technicianName: string | null;
    assignedByName: string | null;
  }): RouterAssignmentWithDetails {
    return {
      ...row.assignment,
      warehouseName: normalizeOptionalName(row.warehouseName),
      technicianName: normalizeOptionalName(row.technicianName),
      assignedByName: normalizeOptionalName(row.assignedByName),
    };
  }

  private buildAssignmentSelectQuery(client: NodePgDatabase<typeof schema>, suffix: string) {
    const technicianUser = alias(schema.users, `assignment_technician_${suffix}`);
    const assignedByUser = alias(schema.users, `assignment_actor_${suffix}`);

    return client
      .select({
        assignment: schema.routerAssignments,
        warehouseName: schema.warehouses.name,
        technicianName: technicianUser.name,
        assignedByName: assignedByUser.name,
      })
      .from(schema.routerAssignments)
      .leftJoin(schema.warehouses, eq(schema.routerAssignments.warehouseId, schema.warehouses.id))
      .leftJoin(technicianUser, eq(schema.routerAssignments.technicianId, technicianUser.id))
      .leftJoin(assignedByUser, eq(schema.routerAssignments.assignedBy, assignedByUser.id));
  }

  async findActiveAssignment(
    routerId: string,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<RouterAssignmentWithDetails | undefined> {
    const client = this.getClient(tx);
    const [row] = await this.buildAssignmentSelectQuery(client, 'active')
      .where(
        and(
          eq(schema.routerAssignments.routerId, routerId),
          isNull(schema.routerAssignments.releasedAt),
        ),
      )
      .limit(1);

    return row ? this.mapAssignmentRow(row) : undefined;
  }

  async releaseActiveAssignment(
    routerId: string,
    releasedAt: Date = new Date(),
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<RouterAssignment | undefined> {
    const client = this.getClient(tx);
    const [row] = await client
      .update(schema.routerAssignments)
      .set({ releasedAt })
      .where(
        and(
          eq(schema.routerAssignments.routerId, routerId),
          isNull(schema.routerAssignments.releasedAt),
        ),
      )
      .returning();

    return row;
  }

  async findAssignmentsByRouter(
    routerId: string,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<RouterAssignmentWithDetails[]> {
    const client = this.getClient(tx);
    const rows = await this.buildAssignmentSelectQuery(client, 'history')
      .where(eq(schema.routerAssignments.routerId, routerId))
      .orderBy(desc(schema.routerAssignments.assignedAt));

    return rows.map((row) => this.mapAssignmentRow(row));
  }

  async createConditionHistory(
    data: NewRouterConditionHistory,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<RouterConditionHistory> {
    const client = this.getClient(tx);
    const [row] = await client.insert(schema.routerConditionHistory).values(data).returning();
    return row;
  }

  async findConditionHistory(
    routerId: string,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<RouterConditionHistoryWithDetails[]> {
    const client = this.getClient(tx);
    const fromWarehouse = alias(schema.warehouses, 'from_warehouse');
    const toWarehouse = alias(schema.warehouses, 'to_warehouse');

    const rows = await client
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

    return rows.map((row) => ({
      ...row.history,
      fromWarehouseName: normalizeOptionalName(row.fromWarehouseName),
      toWarehouseName: normalizeOptionalName(row.toWarehouseName),
      changedByName: normalizeOptionalName(row.changedByName),
    }));
  }

  async createStatusHistory(
    data: NewRouterStatusHistory,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<RouterStatusHistory> {
    const client = this.getClient(tx);
    const [row] = await client.insert(schema.routerStatusHistory).values(data).returning();
    return row;
  }

  async findStatusHistory(
    routerId: string,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<RouterStatusHistoryWithDetails[]> {
    const client = this.getClient(tx);
    const rows = await client
      .select({
        history: schema.routerStatusHistory,
        changedByName: schema.users.name,
      })
      .from(schema.routerStatusHistory)
      .leftJoin(schema.users, eq(schema.routerStatusHistory.changedBy, schema.users.id))
      .where(eq(schema.routerStatusHistory.routerId, routerId))
      .orderBy(desc(schema.routerStatusHistory.createdAt));

    return rows.map((row) => ({
      ...row.history,
      changedByName: normalizeOptionalName(row.changedByName),
    }));
  }

  async findManyWithPagination(
    params: RouterQueryParams,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<{ items: RouterWithDetails[]; total: number }> {
    const client = this.getClient(tx);
    const conditions: (SQL | undefined)[] = [];

    if (params.status) {
      conditions.push(eq(schema.routers.status, params.status));
    }
    if (params.physicalCondition) {
      conditions.push(eq(schema.routers.physicalCondition, params.physicalCondition));
    }
    if (params.warehouseId) {
      conditions.push(eq(schema.routers.warehouseId, params.warehouseId));
    }
    if (params.productId) {
      conditions.push(eq(schema.routers.productId, params.productId));
    }
    if (params.search) {
      const s = `%${params.search.trim()}%`;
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
      this.buildRouterDetailSelectQuery(client)
        .where(whereClause)
        .orderBy(desc(schema.routers.createdAt))
        .limit(params.limit)
        .offset(params.offset),
      client.select({ total: count() }).from(schema.routers).where(whereClause),
    ]);

    const items: RouterWithDetails[] = rows.map((row) => this.mapRouterDetailRow(row));

    return { items, total: Number(total) };
  }

  async getWarehouseRouterCounts(
    warehouseId: string,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<{ usable: number; damaged: number; underRepair: number; total: number }> {
    const client = this.getClient(tx);
    const rows = await client
      .select({
        status: schema.routers.status,
        condition: schema.routers.physicalCondition,
      })
      .from(schema.routers)
      .where(eq(schema.routers.warehouseId, warehouseId));

    let usable = 0;
    let damaged = 0;
    let underRepair = 0;

    for (const row of rows) {
      if (row.status === 'AVAILABLE' && row.condition === 'SERVICEABLE') {
        usable += 1;
      }
      if (row.condition === 'DAMAGED' || row.status === 'DAMAGED') {
        damaged += 1;
      }
      if (row.condition === 'UNDER_REPAIR' || row.status === 'UNDER_REPAIR') {
        underRepair += 1;
      }
    }

    return { usable, damaged, underRepair, total: rows.length };
  }

  async countRegisteredUsableInWarehouse(
    warehouseId: string,
    productId: string,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<number> {
    const client = this.getClient(tx);
    const [{ total }] = await client
      .select({ total: count() })
      .from(schema.routers)
      .where(
        and(
          eq(schema.routers.warehouseId, warehouseId),
          eq(schema.routers.productId, productId),
          eq(schema.routers.status, 'AVAILABLE'),
          eq(schema.routers.physicalCondition, 'SERVICEABLE'),
        ),
      );

    return Number(total);
  }

  async countByProductId(productId: string, tx?: NodePgDatabase<typeof schema>): Promise<number> {
    const client = this.getClient(tx);
    const [{ total }] = await client
      .select({ total: count() })
      .from(schema.routers)
      .where(eq(schema.routers.productId, productId));

    return Number(total);
  }
}
