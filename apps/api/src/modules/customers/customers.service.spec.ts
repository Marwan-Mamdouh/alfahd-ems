import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import type { Db } from '../../database/database.module.js';
import { createPgliteTestDb, type PgliteTestDb } from '../../../test/helpers/pglite-db.js';
import { CustomersService } from './customers.service.js';

describe('CustomersService (PGLite)', () => {
  let testDb: PgliteTestDb;
  let service: CustomersService;

  beforeAll(async () => {
    testDb = await createPgliteTestDb();
    service = new CustomersService(testDb.db as unknown as Db);
  });

  beforeEach(async () => {
    await testDb.reset();
  });

  afterAll(async () => {
    await testDb?.close();
  });

  it('creates an ACTIVE customer with GPS and rejects ACTIVE creation without GPS', async () => {
    const withGps = await service.createCustomer({
      name: 'Ahmed Hassan',
      phone: '+201001234567',
      address: '15 Tahrir St, Cairo',
      gpsLat: 30.0444,
      gpsLng: 31.2357,
    });
    expect(withGps.status).toBe('ACTIVE');
    expect(withGps.gpsLat).toBe(30.0444);

    await expect(
      service.createCustomer({
        name: 'Mona Ali',
        phone: '+201009999999',
        address: 'Maadi, Cairo',
      }),
    ).rejects.toThrow();
  });

  it('escapes % and _ wildcards in search', async () => {
    await service.createCustomer({
      name: '100% Fiber',
      phone: '0100_111',
      address: 'Cairo',
      gpsLat: 30.0444,
      gpsLng: 31.2357,
    });
    await service.createCustomer({
      name: 'Normal Customer',
      phone: '0100222',
      address: 'Giza',
      gpsLat: 30.0609,
      gpsLng: 31.2001,
    });

    const pct = await service.findAll({ search: '%', page: 1, limit: 20 });
    expect(pct.total).toBe(1);
    expect(pct.items[0].name).toBe('100% Fiber');

    const underscore = await service.findAll({ search: '0100_111', page: 1, limit: 20 });
    expect(underscore.total).toBe(1);
    expect(underscore.items[0].phone).toBe('0100_111');
  });

  it('returns existing row unchanged on empty PATCH {}', async () => {
    const created = await service.createCustomer({
      name: 'Omar',
      phone: '01003333333',
      address: 'Nasr City',
      gpsLat: 30.0561,
      gpsLng: 31.3301,
    });

    const patched = await service.update(created.id, {});
    expect(patched.updatedAt).toBe(created.updatedAt);
  });

  it('throws NotFoundException for missing customer', async () => {
    await expect(service.findById('99999999-9999-4999-8999-999999999999')).rejects.toThrow(
      NotFoundException,
    );
    await expect(
      service.update('99999999-9999-4999-8999-999999999999', { status: 'INACTIVE' }),
    ).rejects.toThrow(NotFoundException);
  });
});
