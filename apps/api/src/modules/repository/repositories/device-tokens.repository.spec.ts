import { describe, it, expect, vi } from 'vitest';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type * as schema from '../../../database/schema/index.js';
import { deviceTokens, type DeviceToken } from '../../../database/schema/index.js';
import { DeviceTokensRepository } from './device-tokens.repository.js';

function makeDeviceToken(overrides: Partial<DeviceToken> = {}): DeviceToken {
  return {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    userId: '11111111-1111-4111-8111-111111111111',
    deviceId: 'android-device-01',
    token: 'fcm-token-abc',
    platform: 'ANDROID',
    isActive: true,
    lastSeenAt: new Date('2026-10-11T08:00:00.000Z'),
    createdAt: new Date('2026-10-11T08:00:00.000Z'),
    updatedAt: new Date('2026-10-11T08:00:00.000Z'),
    ...overrides,
  };
}

describe('DeviceTokensRepository', () => {
  it('upserts device token on composite (userId, deviceId) unique target and reactivates it', async () => {
    const now = new Date('2026-10-11T09:00:00.000Z');
    const row = makeDeviceToken({ token: 'fcm-rotated-token', updatedAt: now, lastSeenAt: now });
    const returning = vi.fn().mockResolvedValue([row]);
    const onConflictDoUpdate = vi.fn().mockReturnValue({ returning });
    const values = vi.fn().mockReturnValue({ onConflictDoUpdate });
    const dbMock = { insert: vi.fn().mockReturnValue({ values }) };

    const repo = new DeviceTokensRepository(dbMock as unknown as NodePgDatabase<typeof schema>);
    const result = await repo.upsertToken({
      userId: row.userId,
      deviceId: row.deviceId,
      token: 'fcm-rotated-token',
      now,
    });

    expect(result).toEqual(row);
    expect(dbMock.insert).toHaveBeenCalledWith(deviceTokens);
    expect(onConflictDoUpdate).toHaveBeenCalledWith({
      target: [deviceTokens.userId, deviceTokens.deviceId],
      set: {
        token: 'fcm-rotated-token',
        platform: 'ANDROID',
        isActive: true,
        lastSeenAt: now,
        updatedAt: now,
      },
    });
  });

  it('soft-deactivates token for (userId, deviceId) and returns null if missing', async () => {
    const row = makeDeviceToken({ isActive: false });
    const returning = vi.fn().mockResolvedValueOnce([row]).mockResolvedValueOnce([]);
    const where = vi.fn().mockReturnValue({ returning });
    const set = vi.fn().mockReturnValue({ where });
    const dbMock = { update: vi.fn().mockReturnValue({ set }) };

    const repo = new DeviceTokensRepository(dbMock as unknown as NodePgDatabase<typeof schema>);
    const now = new Date('2026-10-11T10:00:00.000Z');

    await expect(repo.deactivateForUserDevice(row.userId, row.deviceId, now)).resolves.toEqual(row);
    expect(set).toHaveBeenCalledWith({ isActive: false, updatedAt: now });

    await expect(
      repo.deactivateForUserDevice(row.userId, 'missing-device', now),
    ).resolves.toBeNull();
  });

  it('finds active tokens by userId and short-circuits empty userIds list', async () => {
    const row = makeDeviceToken();
    const where = vi.fn().mockResolvedValue([row]);
    const from = vi.fn().mockReturnValue({ where });
    const dbMock = { select: vi.fn().mockReturnValue({ from }) };

    const repo = new DeviceTokensRepository(dbMock as unknown as NodePgDatabase<typeof schema>);

    await expect(repo.findActiveByUserIds([])).resolves.toEqual([]);
    expect(dbMock.select).not.toHaveBeenCalled();

    await expect(repo.findActiveByUserId(row.userId)).resolves.toEqual([row]);
    await expect(repo.findActiveByUserIds([row.userId])).resolves.toEqual([row]);
    expect(dbMock.select).toHaveBeenCalledTimes(2);
  });

  it('soft-deactivates stale tokens in bulk and short-circuits empty token arrays', async () => {
    const returning = vi.fn().mockResolvedValue([{ id: 'id-1' }, { id: 'id-2' }]);
    const where = vi.fn().mockReturnValue({ returning });
    const set = vi.fn().mockReturnValue({ where });
    const dbMock = { update: vi.fn().mockReturnValue({ set }) };

    const repo = new DeviceTokensRepository(dbMock as unknown as NodePgDatabase<typeof schema>);
    const now = new Date('2026-10-11T11:00:00.000Z');

    await expect(repo.deactivateByTokens([], now)).resolves.toBe(0);
    expect(dbMock.update).not.toHaveBeenCalled();

    await expect(repo.deactivateByTokens(['stale-1', 'stale-2'], now)).resolves.toBe(2);
    expect(set).toHaveBeenCalledWith({ isActive: false, updatedAt: now });
  });
});
