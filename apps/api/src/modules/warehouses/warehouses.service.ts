import { Injectable, ConflictException, NotFoundException } from '@nestjs/common';
import { RepositoryService } from '../repository/repository.service.js';
import type { UpdateWarehouseInput, Warehouse } from './warehouse.types.js';
import type { CreateWarehouseDto, UpdateWarehouseDto, QueryWarehousesDto } from './dto/index.js';

@Injectable()
export class WarehousesService {
  constructor(private readonly repo: RepositoryService) {}

  async createWarehouse(dto: CreateWarehouseDto): Promise<Warehouse> {
    const trimmedName = dto.name.trim();

    return this.repo.transaction(async (tx) => {
      const existing = await this.repo.warehouses.findByName(trimmedName, tx);
      if (existing) {
        throw new ConflictException(`Warehouse with name "${trimmedName}" already exists`);
      }

      if (typeof dto.managerId === 'string') {
        await this.repo.users.ensureActiveWarehouseManager(dto.managerId, tx);
      }

      return this.repo.warehouses.create(
        {
          name: trimmedName,
          address: dto.address.trim(),
          latitude: dto.latitude,
          longitude: dto.longitude,
          geofenceRadiusMeters: dto.geofenceRadiusMeters ?? 150,
          managerId: dto.managerId ?? null,
        },
        tx,
      );
    });
  }

  async findAll(query: QueryWarehousesDto): Promise<{ items: Warehouse[]; total: number }> {
    return this.repo.warehouses.findManyWithPagination({
      search: query.search,
      limit: query.limit,
      offset: query.offset,
    });
  }

  async findById(id: string): Promise<Warehouse> {
    const warehouse = await this.repo.warehouses.findById(id);
    if (!warehouse) {
      throw new NotFoundException(`Warehouse with ID "${id}" was not found`);
    }
    return warehouse;
  }

  async update(id: string, dto: UpdateWarehouseDto): Promise<Warehouse> {
    return this.repo.transaction(async (tx) => {
      const existing = await this.repo.warehouses.findByIdForUpdate(id, tx);
      if (!existing) {
        throw new NotFoundException(`Warehouse with ID "${id}" was not found`);
      }

      const updates: UpdateWarehouseInput = {};

      if (dto.name !== undefined) {
        const trimmedName = dto.name.trim();
        if (trimmedName !== existing.name) {
          const nameConflict = await this.repo.warehouses.findByName(trimmedName, tx);
          if (nameConflict && nameConflict.id !== id) {
            throw new ConflictException(`Warehouse name "${trimmedName}" is already taken`);
          }
          updates.name = trimmedName;
        }
      }

      if (dto.address !== undefined) updates.address = dto.address.trim();
      if (dto.latitude !== undefined) updates.latitude = dto.latitude;
      if (dto.longitude !== undefined) updates.longitude = dto.longitude;
      if (dto.geofenceRadiusMeters !== undefined) {
        updates.geofenceRadiusMeters = dto.geofenceRadiusMeters;
      }

      const isUnchangedManager =
        dto.managerId === null
          ? existing.managerId === null
          : existing.managerId !== null &&
            dto.managerId !== undefined &&
            dto.managerId.toLowerCase() === existing.managerId.toLowerCase();

      if (dto.managerId !== undefined && !isUnchangedManager) {
        if (dto.managerId !== null) {
          await this.repo.users.ensureActiveWarehouseManager(dto.managerId, tx);
        }
        updates.managerId = dto.managerId;
      }

      if (Object.keys(updates).length === 0) {
        return existing;
      }

      const updated = await this.repo.warehouses.updateWarehouse(id, updates, tx);
      if (!updated) {
        throw new NotFoundException(`Warehouse with ID "${id}" was not found`);
      }

      return updated;
    });
  }

  async remove(id: string): Promise<void> {
    return this.repo.transaction(async (tx) => {
      const existing = await this.repo.warehouses.findByIdForUpdate(id, tx);
      if (!existing) {
        throw new NotFoundException(`Warehouse with ID "${id}" was not found`);
      }

      const { canDelete, reason } = await this.repo.warehouses.canDeleteWarehouse(id, tx);
      if (!canDelete) {
        throw new ConflictException(
          reason ??
            'Cannot deactivate warehouse due to active inventory, staff, located routers, or active custody',
        );
      }

      await this.repo.warehouses.softDeactivate(id, tx);
    });
  }
}
