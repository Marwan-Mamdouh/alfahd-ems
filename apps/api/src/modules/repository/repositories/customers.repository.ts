import { Inject, Injectable } from '@nestjs/common';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { and, count, desc, eq, ilike, or, type SQL } from 'drizzle-orm';
import type { CustomerStatus } from '@alfahd/types';
import * as schema from '../../../database/schema/index.js';
import { customers, type Customer, type NewCustomer } from '../../../database/schema/index.js';
import { DRIZZLE } from '../../../database/database.module.js';
import { BaseRepository } from './base.repository.js';

export interface QueryCustomersParams {
  status?: CustomerStatus;
  search?: string;
  limit: number;
  offset: number;
}

export interface UpdateCustomerData {
  name?: string;
  phone?: string;
  address?: string;
  gpsLat?: number | null;
  gpsLng?: number | null;
  status?: CustomerStatus;
}

@Injectable()
export class CustomersRepository extends BaseRepository<
  Customer,
  NewCustomer,
  typeof customers,
  typeof schema
> {
  constructor(@Inject(DRIZZLE) protected override readonly db: NodePgDatabase<typeof schema>) {
    super(db, customers);
  }

  private getClient(tx?: NodePgDatabase<typeof schema>): NodePgDatabase<typeof schema> {
    return tx ?? this.db;
  }

  override async findById(
    id: string,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<Customer | null> {
    const client = this.getClient(tx);
    const [row] = await client
      .select()
      .from(schema.customers)
      .where(eq(schema.customers.id, id))
      .limit(1);

    return row ?? null;
  }

  override async create(
    data: Omit<NewCustomer, 'id'> & Partial<Pick<NewCustomer, 'id'>>,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<Customer> {
    const client = this.getClient(tx);
    const [row] = await client.insert(schema.customers).values(data).returning();
    return row;
  }

  async updateCustomer(
    id: string,
    data: UpdateCustomerData,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<Customer | undefined> {
    const client = this.getClient(tx);
    const [updated] = await client
      .update(schema.customers)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(schema.customers.id, id))
      .returning();

    return updated;
  }

  async findManyWithPagination(
    params: QueryCustomersParams,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<{ items: Customer[]; total: number }> {
    const client = this.getClient(tx);
    const conditions: SQL[] = [];

    if (params.status) {
      conditions.push(eq(schema.customers.status, params.status));
    }

    if (params.search && params.search.trim().length > 0) {
      const pattern = `%${params.search.trim()}%`;
      conditions.push(
        or(ilike(schema.customers.name, pattern), ilike(schema.customers.phone, pattern))!,
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [{ total }] = await client
      .select({ total: count() })
      .from(schema.customers)
      .where(whereClause);

    const items = await client
      .select()
      .from(schema.customers)
      .where(whereClause)
      .orderBy(desc(schema.customers.createdAt))
      .limit(params.limit)
      .offset(params.offset);

    return { items, total: Number(total) };
  }
}
