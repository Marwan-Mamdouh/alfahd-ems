import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import type { Customer } from '../../database/schema/index.js';
import type { RepositoryService } from '../repository/repository.service.js';
import { CustomersService } from './customers.service.js';

function makeCustomer(overrides: Partial<Customer> = {}): Customer {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Ahmed Hassan',
    phone: '+201001234567',
    address: '15 Tahrir St, Cairo',
    gpsLat: 30.0444,
    gpsLng: 31.2357,
    status: 'ACTIVE',
    createdAt: new Date('2026-12-19T00:00:00.000Z'),
    updatedAt: new Date('2026-12-19T00:00:00.000Z'),
    ...overrides,
  };
}

describe('CustomersService', () => {
  const customersRepo = {
    create: vi.fn(),
    findById: vi.fn(),
    updateCustomer: vi.fn(),
    findManyWithPagination: vi.fn(),
  };

  let service: CustomersService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new CustomersService({
      customers: customersRepo,
    } as unknown as RepositoryService);
  });

  describe('createCustomer', () => {
    it('trims text fields and returns a mapped CustomerDto with GPS coordinates', async () => {
      const row = makeCustomer();
      customersRepo.create.mockResolvedValue(row);

      const result = await service.createCustomer({
        name: '  Ahmed Hassan  ',
        phone: ' +201001234567 ',
        address: ' 15 Tahrir St, Cairo ',
        gpsLat: 30.0444,
        gpsLng: 31.2357,
      });

      expect(customersRepo.create).toHaveBeenCalledWith({
        name: 'Ahmed Hassan',
        phone: '+201001234567',
        address: '15 Tahrir St, Cairo',
        gpsLat: 30.0444,
        gpsLng: 31.2357,
      });
      expect(result).toEqual({
        id: row.id,
        name: row.name,
        phone: row.phone,
        address: row.address,
        gpsLat: 30.0444,
        gpsLng: 31.2357,
        status: 'ACTIVE',
        createdAt: '2026-12-19T00:00:00.000Z',
        updatedAt: '2026-12-19T00:00:00.000Z',
      });
    });

    it('defaults omitted GPS coordinates to null', async () => {
      customersRepo.create.mockResolvedValue(makeCustomer({ gpsLat: null, gpsLng: null }));

      const result = await service.createCustomer({
        name: 'Mona Ali',
        phone: '+201009999999',
        address: 'Maadi, Cairo',
      });

      expect(customersRepo.create).toHaveBeenCalledWith({
        name: 'Mona Ali',
        phone: '+201009999999',
        address: 'Maadi, Cairo',
        gpsLat: null,
        gpsLng: null,
      });
      expect(result.gpsLat).toBeNull();
      expect(result.gpsLng).toBeNull();
    });
  });

  describe('findAll', () => {
    it('passes status, search, limit, and calculated offset to the repository', async () => {
      const row = makeCustomer();
      customersRepo.findManyWithPagination.mockResolvedValue({ items: [row], total: 1 });

      const result = await service.findAll({
        status: 'ACTIVE',
        search: 'Ahmed',
        page: 2,
        limit: 10,
      });

      expect(customersRepo.findManyWithPagination).toHaveBeenCalledWith({
        status: 'ACTIVE',
        search: 'Ahmed',
        limit: 10,
        offset: 10,
      });
      expect(result.total).toBe(1);
      expect(result.items).toHaveLength(1);
      expect(result.items[0].id).toBe(row.id);
    });
  });

  describe('findById', () => {
    it('returns the customer when found', async () => {
      customersRepo.findById.mockResolvedValue(makeCustomer());

      const result = await service.findById('11111111-1111-4111-8111-111111111111');
      expect(result.name).toBe('Ahmed Hassan');
    });

    it('throws NotFoundException when customer does not exist', async () => {
      customersRepo.findById.mockResolvedValue(null);

      await expect(service.findById('missing-id')).rejects.toThrow(NotFoundException);
    });
  });

  describe('update', () => {
    it('updates provided fields and soft status without affecting omitted fields', async () => {
      const existing = makeCustomer();
      const updated = makeCustomer({ status: 'SUSPENDED', address: 'New Address' });
      customersRepo.findById.mockResolvedValue(existing);
      customersRepo.updateCustomer.mockResolvedValue(updated);

      const result = await service.update(existing.id, {
        address: '  New Address  ',
        status: 'SUSPENDED',
      });

      expect(customersRepo.updateCustomer).toHaveBeenCalledWith(existing.id, {
        address: 'New Address',
        status: 'SUSPENDED',
      });
      expect(result.status).toBe('SUSPENDED');
      expect(result.address).toBe('New Address');
    });

    it('throws NotFoundException when updating a missing customer', async () => {
      customersRepo.findById.mockResolvedValue(null);

      await expect(service.update('missing-id', { status: 'INACTIVE' })).rejects.toThrow(
        NotFoundException,
      );
      expect(customersRepo.updateCustomer).not.toHaveBeenCalled();
    });
  });
});
