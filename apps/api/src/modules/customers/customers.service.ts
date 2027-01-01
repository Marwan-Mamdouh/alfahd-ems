import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, count, desc, eq, ilike, or, type SQL } from 'drizzle-orm';
import type { CustomerDto } from '@alfahd/types';
import { DRIZZLE, type Db, type DbOrTx } from '../../database/database.module.js';
import { customers, type Customer } from '../../database/schema/index.js';
import type { CreateCustomerDto, QueryCustomersDto, UpdateCustomerDto } from './dto/index.js';

function toCustomerDto(row: Customer): CustomerDto {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    address: row.address,
    // Temporary M3a stub defaults until the M4b CRM migration adds these columns.
    nationalId: null,
    subscriptionPlan: null,
    gpsLat: row.gpsLat,
    gpsLng: row.gpsLng,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class CustomersService {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  async createCustomer(dto: CreateCustomerDto, dbOrTx: DbOrTx = this.db): Promise<CustomerDto> {
    const [created] = await dbOrTx
      .insert(customers)
      .values({
        name: dto.name,
        phone: dto.phone,
        address: dto.address,
        gpsLat: dto.gpsLat ?? null,
        gpsLng: dto.gpsLng ?? null,
      })
      .returning();

    return toCustomerDto(created);
  }

  async findAll(
    query: QueryCustomersDto,
    dbOrTx: DbOrTx = this.db,
  ): Promise<{ items: CustomerDto[]; total: number }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    const conditions: SQL[] = [];

    if (query.status) {
      conditions.push(eq(customers.status, query.status));
    }

    if (query.search && query.search.trim().length > 0) {
      const escaped = query.search.trim().replace(/[\\%_]/g, '\\$&');
      const pattern = `%${escaped}%`;
      conditions.push(or(ilike(customers.name, pattern), ilike(customers.phone, pattern))!);
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [{ total }] = await dbOrTx.select({ total: count() }).from(customers).where(whereClause);

    const items = await dbOrTx
      .select()
      .from(customers)
      .where(whereClause)
      .orderBy(desc(customers.createdAt))
      .limit(limit)
      .offset(offset);

    return {
      items: items.map(toCustomerDto),
      total: Number(total),
    };
  }

  async findById(id: string, dbOrTx: DbOrTx = this.db): Promise<CustomerDto> {
    const [customer] = await dbOrTx.select().from(customers).where(eq(customers.id, id)).limit(1);

    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    return toCustomerDto(customer);
  }

  async update(id: string, dto: UpdateCustomerDto, dbOrTx: DbOrTx = this.db): Promise<CustomerDto> {
    const [existing] = await dbOrTx.select().from(customers).where(eq(customers.id, id)).limit(1);

    if (!existing) {
      throw new NotFoundException('Customer not found');
    }

    const patchData = {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
      ...(dto.address !== undefined ? { address: dto.address } : {}),
      ...(dto.gpsLat !== undefined ? { gpsLat: dto.gpsLat } : {}),
      ...(dto.gpsLng !== undefined ? { gpsLng: dto.gpsLng } : {}),
      ...(dto.status !== undefined ? { status: dto.status } : {}),
    };

    if (Object.keys(patchData).length === 0) {
      return toCustomerDto(existing);
    }

    const [updated] = await dbOrTx
      .update(customers)
      .set({ ...patchData, updatedAt: new Date() })
      .where(eq(customers.id, id))
      .returning();

    if (!updated) {
      throw new NotFoundException('Customer not found');
    }

    return toCustomerDto(updated);
  }
}
