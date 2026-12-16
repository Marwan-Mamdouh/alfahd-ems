import { describe, it, expect } from 'vitest';
import { HttpStatus, ServiceUnavailableException } from '@nestjs/common';
import { NotificationsService } from './notifications.service.js';

describe('NotificationsService', () => {
  it('throws 503 contract-pending for enqueuePush stub', async () => {
    const service = new NotificationsService();

    await expect(service.enqueuePush([])).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(service.enqueuePush([])).rejects.toMatchObject({
      status: HttpStatus.SERVICE_UNAVAILABLE,
      response: { code: 'contract-pending' },
    });
  });
});
