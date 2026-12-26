import { BadRequestException } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Queue } from 'bullmq';
import { UnrecoverableError } from 'bullmq';
import { eq } from 'drizzle-orm';
import type { Messaging } from 'firebase-admin/messaging';
import { Role, type PushNotificationType, type SendPushJobPayload } from '@alfahd/types';
import { createPgliteTestDb, type PgliteTestDb } from '../../test/helpers/pglite-db.js';
import type { ClockService } from '../common/services/clock.service.js';
import type { Db } from '../database/database.module.js';
import { deviceTokens, users } from '../database/schema/index.js';
import { NotificationsService } from './notifications.service.js';
import { FcmPushProvider, NoopPushProvider } from './push-provider.js';

describe('NotificationsService (PGLite + BullMQ/FCM boundary)', () => {
  let harness: PgliteTestDb;
  let queueMock: { addBulk: ReturnType<typeof vi.fn> };
  let clockMock: { now: ReturnType<typeof vi.fn<() => Date>> };

  const TECH_ID = '44444444-4444-4444-8444-444444444444';
  const FIXED_NOW = new Date('2026-12-25T10:00:00.000Z');

  beforeAll(async () => {
    harness = await createPgliteTestDb();
  }, 60_000);

  afterAll(async () => {
    await harness?.close();
  });

  beforeEach(async () => {
    await harness.reset();
    await harness.db.insert(users).values({
      id: TECH_ID,
      name: 'Tarek Tech',
      email: 'tarek@alfahd.local',
      passwordHash: 'hash',
      role: Role.TECHNICIAN,
      status: 'ACTIVE',
      isActive: true,
    });

    queueMock = {
      addBulk: vi.fn().mockResolvedValue([]),
    };
    clockMock = {
      now: vi.fn(() => FIXED_NOW),
    };
  });

  describe('enqueuePush', () => {
    it('does nothing when given an empty jobs array', async () => {
      const service = new NotificationsService(
        harness.db as unknown as Db,
        clockMock as unknown as ClockService,
        queueMock as unknown as Queue,
        new NoopPushProvider(),
      );

      await service.enqueuePush([]);

      expect(queueMock.addBulk).not.toHaveBeenCalled();
    });

    it('enqueues push jobs onto BullMQ notifications queue with stringified data values', async () => {
      const service = new NotificationsService(
        harness.db as unknown as Db,
        clockMock as unknown as ClockService,
        queueMock as unknown as Queue,
        new NoopPushProvider(),
      );

      const jobs: SendPushJobPayload[] = [
        {
          type: 'BATCH_CONFIRMED',
          recipientUserId: TECH_ID,
          title: 'Morning batch confirmed',
          body: 'You have 3 assigned tickets',
          data: {
            type: 'BATCH_CONFIRMED',
            batchId: 'batch-1',
            ticketCount: '3',
            firstTicketId: 'ticket-1',
            deepLink: 'alfahd://tickets/ticket-1',
          },
        },
        {
          type: 'URGENT_ASSIGNED',
          recipientUserId: TECH_ID,
          title: 'Urgent ticket assigned',
          body: 'Ticket T-100 requires immediate action',
          data: {
            type: 'URGENT_ASSIGNED',
            ticketId: 'ticket-100',
            ticketNumber: 'T-100',
            priority: 'URGENT',
            deepLink: 'alfahd://tickets/ticket-100',
          },
        },
      ];

      await service.enqueuePush(jobs);

      expect(queueMock.addBulk).toHaveBeenCalledTimes(1);
      const bulkArg = queueMock.addBulk.mock.calls[0][0] as Array<{
        name: string;
        data: SendPushJobPayload;
      }>;
      expect(bulkArg).toHaveLength(2);
      expect(bulkArg[0].name).toBe('BATCH_CONFIRMED');
      expect(bulkArg[0].data.recipientUserId).toBe(TECH_ID);
      expect(bulkArg[0].data.data.deepLink).toBe('alfahd://tickets/ticket-1');
      expect(bulkArg[1].name).toBe('URGENT_ASSIGNED');
      expect(bulkArg[1].data.data.deepLink).toBe('alfahd://tickets/ticket-100');
    });
  });

  describe('deliverPush', () => {
    it('completes cleanly in noop mode without external calls and ignores inactive tokens', async () => {
      await harness.db.insert(deviceTokens).values([
        {
          userId: TECH_ID,
          deviceId: 'dev-active',
          token: 'token-active-1',
          platform: 'ANDROID',
          isActive: true,
        },
        {
          userId: TECH_ID,
          deviceId: 'dev-inactive',
          token: 'token-inactive-1',
          platform: 'ANDROID',
          isActive: false,
        },
      ]);

      const noopProvider = new NoopPushProvider();
      const sendSpy = vi.spyOn(noopProvider, 'sendMulticast');
      const service = new NotificationsService(
        harness.db as unknown as Db,
        clockMock as unknown as ClockService,
        queueMock as unknown as Queue,
        noopProvider,
      );

      const summary = await service.deliverPush({
        type: 'TICKET_REASSIGNED_IN',
        recipientUserId: TECH_ID,
        title: 'Ticket reassigned',
        body: 'Ticket T-42 assigned to you',
        data: {
          type: 'TICKET_REASSIGNED_IN',
          ticketId: 'ticket-42',
          ticketNumber: 'T-42',
          deepLink: 'alfahd://tickets/ticket-42',
        },
      });

      expect(sendSpy).toHaveBeenCalledTimes(1);
      expect(sendSpy).toHaveBeenCalledWith({
        tokens: ['token-active-1'],
        title: 'Ticket reassigned',
        body: 'Ticket T-42 assigned to you',
        data: {
          type: 'TICKET_REASSIGNED_IN',
          ticketId: 'ticket-42',
          ticketNumber: 'T-42',
          deepLink: 'alfahd://tickets/ticket-42',
        },
      });
      expect(summary).toEqual({
        tokenCount: 1,
        batchCount: 1,
        successCount: 1,
        failureCount: 0,
        deactivatedCount: 0,
      });
    });

    it('returns zero counts without calling provider when user has no active tokens', async () => {
      const messagingMock = {
        sendEachForMulticast: vi.fn(),
      } as unknown as Messaging;
      const service = new NotificationsService(
        harness.db as unknown as Db,
        clockMock as unknown as ClockService,
        queueMock as unknown as Queue,
        new FcmPushProvider(messagingMock),
      );

      const summary = await service.deliverPush({
        type: 'TICKET_REASSIGNED_OUT',
        recipientUserId: TECH_ID,
        title: 'Ticket reassigned away',
        body: 'Ticket T-42 was reassigned',
        data: {
          type: 'TICKET_REASSIGNED_OUT',
          ticketId: 'ticket-42',
          ticketNumber: 'T-42',
          deepLink: 'alfahd://tickets',
        },
      });

      expect(messagingMock.sendEachForMulticast).not.toHaveBeenCalled();
      expect(summary).toEqual({
        tokenCount: 0,
        batchCount: 0,
        successCount: 0,
        failureCount: 0,
        deactivatedCount: 0,
      });
    });

    it('chunks >500 tokens into batches of <=500 and auto-deactivates unregistered/invalid FCM tokens only', async () => {
      const totalTokens = 1200;
      await harness.db.insert(deviceTokens).values(
        Array.from({ length: totalTokens }, (_, index) => ({
          userId: TECH_ID,
          deviceId: `dev-${index}`,
          token: `fcm-token-${index}`,
          platform: 'ANDROID' as const,
          isActive: true,
        })),
      );

      const notRegisteredToken = 'fcm-token-10';
      const invalidToken = 'fcm-token-550';
      const transientErrorToken = 'fcm-token-1100';

      const sendEachForMulticast = vi.fn(
        async (message: {
          tokens: string[];
          notification?: { title?: string; body?: string };
          data?: Record<string, string>;
        }) => {
          const responses = message.tokens.map((tok) => {
            if (tok === notRegisteredToken) {
              return {
                success: false,
                error: {
                  code: 'messaging/registration-token-not-registered',
                  message: 'Not registered',
                },
              };
            }
            if (tok === invalidToken) {
              return {
                success: false,
                error: {
                  code: 'messaging/invalid-registration-token',
                  message: 'Invalid token',
                },
              };
            }
            if (tok === transientErrorToken) {
              return {
                success: false,
                error: {
                  code: 'messaging/internal-error',
                  message: 'Transient error',
                },
              };
            }
            return { success: true, messageId: `msg-${tok}` };
          });

          const failureCount = responses.filter((r) => !r.success).length;
          return {
            responses,
            successCount: responses.length - failureCount,
            failureCount,
          };
        },
      );

      const service = new NotificationsService(
        harness.db as unknown as Db,
        clockMock as unknown as ClockService,
        queueMock as unknown as Queue,
        new FcmPushProvider({ sendEachForMulticast } as unknown as Messaging),
      );

      const summary = await service.deliverPush({
        type: 'URGENT_ASSIGNED',
        recipientUserId: TECH_ID,
        title: 'Urgent outage',
        body: 'Handle immediately',
        data: {
          type: 'URGENT_ASSIGNED',
          ticketId: 't-999',
          ticketNumber: 'T-999',
          priority: 'URGENT',
          deepLink: 'alfahd://tickets/t-999',
        },
      });

      expect(sendEachForMulticast).toHaveBeenCalledTimes(3);
      expect(sendEachForMulticast.mock.calls[0][0].tokens).toHaveLength(500);
      expect(sendEachForMulticast.mock.calls[1][0].tokens).toHaveLength(500);
      expect(sendEachForMulticast.mock.calls[2][0].tokens).toHaveLength(200);
      expect(sendEachForMulticast.mock.calls[0][0].notification).toEqual({
        title: 'Urgent outage',
        body: 'Handle immediately',
      });
      expect(sendEachForMulticast.mock.calls[0][0].data).toEqual({
        type: 'URGENT_ASSIGNED',
        ticketId: 't-999',
        ticketNumber: 'T-999',
        priority: 'URGENT',
        deepLink: 'alfahd://tickets/t-999',
      });

      expect(summary).toEqual({
        tokenCount: 1200,
        batchCount: 3,
        successCount: 1197,
        failureCount: 3,
        deactivatedCount: 2,
      });

      const allRows = await harness.db
        .select()
        .from(deviceTokens)
        .where(eq(deviceTokens.userId, TECH_ID));
      const inactiveTokens = allRows.filter((row) => !row.isActive).map((row) => row.token);
      expect(inactiveTokens.sort()).toEqual([notRegisteredToken, invalidToken].sort());

      const transientRow = allRows.find((row) => row.token === transientErrorToken);
      expect(transientRow?.isActive).toBe(true);
    });

    it('throws UnrecoverableError on malformed, non-UUID, or unknown-type push job payloads', async () => {
      const service = new NotificationsService(
        harness.db as unknown as Db,
        clockMock as unknown as ClockService,
        queueMock as unknown as Queue,
        new NoopPushProvider(),
      );

      await expect(service.deliverPush({} as SendPushJobPayload)).rejects.toThrow(
        UnrecoverableError,
      );

      await expect(
        service.deliverPush({
          type: 'BATCH_CONFIRMED',
          recipientUserId: 'not-a-uuid',
          title: 'Batch',
          body: 'Confirmed',
          data: { type: 'BATCH_CONFIRMED' },
        }),
      ).rejects.toThrow(UnrecoverableError);

      await expect(
        service.deliverPush({
          type: 'UNKNOWN_TYPE' as PushNotificationType,
          recipientUserId: TECH_ID,
          title: 'Batch',
          body: 'Confirmed',
          data: { type: 'UNKNOWN_TYPE' },
        }),
      ).rejects.toThrow(UnrecoverableError);
    });

    it('rejects invalid job payloads on enqueuePush before queuing', async () => {
      const service = new NotificationsService(
        harness.db as unknown as Db,
        clockMock as unknown as ClockService,
        queueMock as unknown as Queue,
        new NoopPushProvider(),
      );

      await expect(
        service.enqueuePush([
          {
            type: 'BATCH_CONFIRMED',
            recipientUserId: 'not-a-uuid',
            title: 'Batch',
            body: 'Confirmed',
            data: { type: 'BATCH_CONFIRMED' },
          },
        ]),
      ).rejects.toThrow(BadRequestException);
      expect(queueMock.addBulk).not.toHaveBeenCalled();
    });

    it('deactivates stale tokens from completed chunks immediately even if a later chunk fails', async () => {
      await harness.db.insert(deviceTokens).values(
        Array.from({ length: 505 }, (_, index) => ({
          userId: TECH_ID,
          deviceId: `dev-${index}`,
          token: `tok-${index}`,
          platform: 'ANDROID' as const,
          isActive: true,
        })),
      );

      let call = 0;
      const sendEachForMulticast = vi.fn(async (message: { tokens: string[] }) => {
        call += 1;
        if (call === 1) {
          const responses = message.tokens.map((tok, i) =>
            i === 0
              ? {
                  success: false,
                  error: {
                    code: 'messaging/registration-token-not-registered',
                    message: 'Not registered',
                  },
                }
              : { success: true, messageId: `m-${tok}` },
          );
          return { responses, successCount: 499, failureCount: 1 };
        }
        throw new Error('FCM upstream temporarily unavailable');
      });

      const service = new NotificationsService(
        harness.db as unknown as Db,
        clockMock as unknown as ClockService,
        queueMock as unknown as Queue,
        new FcmPushProvider({ sendEachForMulticast } as unknown as Messaging),
      );

      await expect(
        service.deliverPush({
          type: 'URGENT_ASSIGNED',
          recipientUserId: TECH_ID,
          title: 'Urgent',
          body: 'Test',
          data: { type: 'URGENT_ASSIGNED', deepLink: 'alfahd://tickets/1' },
        }),
      ).rejects.toThrow('FCM upstream temporarily unavailable');

      const [staleRow] = await harness.db
        .select()
        .from(deviceTokens)
        .where(eq(deviceTokens.token, 'tok-0'));
      expect(staleRow?.isActive).toBe(false);
    });
  });
});
