import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import type { SendPushJobPayloadDto } from '@alfahd/types';

@Injectable()
export class NotificationsService {
  async enqueuePush(_jobs: SendPushJobPayloadDto[]): Promise<void> {
    // TODO(WS-D): Enqueue push jobs on BullMQ 'notifications' queue per docs/contracts/push-payload.md §3
    throw new ServiceUnavailableException({
      code: 'contract-pending',
      message: 'NotificationsService.enqueuePush is not yet implemented (pending WS-D)',
    });
  }
}
