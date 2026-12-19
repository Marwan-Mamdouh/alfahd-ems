import { Injectable, NotFoundException } from '@nestjs/common';
import type { CustomerDto } from '@alfahd/types';
import type { Customer } from '../../database/schema/index.js';
import { RepositoryService } from '../repository/repository.service.js';
import type { CreateCustomerDto, QueryCustomersDto, UpdateCustomerDto } from './dto/index.js';

function toCustomerDto(row: Customer): CustomerDto {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    address: row.address,
    gpsLat: row.gpsLat,
    gpsLng: row.gpsLng,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class CustomersService {
  constructor(private readonly repository: RepositoryService) {}

  async createCustomer(dto: CreateCustomerDto): Promise<CustomerDto> {
    const created = await this.repository.customers.create({
      name: dto.name.trim(),
      phone: dto.phone.trim(),
      address: dto.address.trim(),
      gpsLat: dto.gpsLat ?? null,
      gpsLng: dto.gpsLng ?? null,
    });

    return toCustomerDto(created);
  }

  async findAll(query: QueryCustomersDto): Promise<{ items: CustomerDto[]; total: number }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    const { items, total } = await this.repository.customers.findManyWithPagination({
      status: query.status,
      search: query.search,
      limit,
      offset,
    });

    return {
      items: items.map(toCustomerDto),
      total,
    };
  }

  async findById(id: string): Promise<CustomerDto> {
    const customer = await this.repository.customers.findById(id);
    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    return toCustomerDto(customer);
  }

  async update(id: string, dto: UpdateCustomerDto): Promise<CustomerDto> {
    const existing = await this.repository.customers.findById(id);
    if (!existing) {
      throw new NotFoundException('Customer not found');
    }

    const updated = await this.repository.customers.updateCustomer(id, {
      ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
      ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
      ...(dto.address !== undefined ? { address: dto.address.trim() } : {}),
      ...(dto.gpsLat !== undefined ? { gpsLat: dto.gpsLat } : {}),
      ...(dto.gpsLng !== undefined ? { gpsLng: dto.gpsLng } : {}),
      ...(dto.status !== undefined ? { status: dto.status } : {}),
    });

    if (!updated) {
      throw new NotFoundException('Customer not found');
    }

    return toCustomerDto(updated);
  }
}
