import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  type OnGatewayConnection,
  type OnGatewayInit,
} from '@nestjs/websockets';
import { Role, type LiveTechnicianLocationDto, type LocationPingAckDto } from '@alfahd/types';
import type { Server, Socket } from 'socket.io';
import { z } from 'zod';
import type { AccessTokenPayload } from '../auth/auth.service.js';
import { TrackingService } from './tracking.service.js';

export const LIVE_MAP_ROOM = 'live-map';

interface SocketUserData {
  userId: string;
  role: Role;
}

interface ServerToClientEvents {
  ws_error: (payload: { code: string; message: string }) => void;
  'live-map:update': (payload: LiveTechnicianLocationDto) => void;
}

type AuthenticatedSocket = Socket<
  Record<string, never>,
  ServerToClientEvents,
  Record<string, never>,
  { user?: SocketUserData }
>;

type TrackingServer = Server<
  Record<string, never>,
  ServerToClientEvents,
  Record<string, never>,
  { user?: SocketUserData }
>;

const locationPingSchema = z.object({
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  accuracyM: z.number().finite().min(0).optional(),
  speedMps: z.number().finite().min(0).optional(),
  recordedAt: z.string().optional(),
});

function extractHandshakeToken(socket: Socket): string | undefined {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === 'string' && authToken.trim().length > 0) {
    return authToken.trim();
  }

  const header = socket.handshake.headers?.authorization;
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    const token = header.slice('Bearer '.length).trim();
    if (token.length > 0) {
      return token;
    }
  }

  return undefined;
}

function canAccessLiveMap(role?: Role): boolean {
  return role === Role.ADMIN || role === Role.CS;
}

@WebSocketGateway({
  namespace: '/tracking',
  cors: { origin: true, credentials: true },
})
export class TrackingGateway implements OnGatewayInit, OnGatewayConnection {
  private readonly logger = new Logger(TrackingGateway.name);

  @WebSocketServer()
  server!: TrackingServer;

  constructor(
    private readonly jwtService: JwtService,
    private readonly trackingService: TrackingService,
  ) {}

  afterInit(server: TrackingServer): void {
    server.use((socket: AuthenticatedSocket, next) => {
      const token = extractHandshakeToken(socket);
      if (!token) {
        next(new Error('Unauthorized'));
        return;
      }

      try {
        const payload = this.jwtService.verify<AccessTokenPayload>(token);
        if (!payload?.sub || !payload?.role) {
          next(new Error('Unauthorized'));
          return;
        }

        socket.data.user = {
          userId: payload.sub,
          role: payload.role,
        };
        next();
      } catch (err) {
        this.logger.debug(
          `Rejected /tracking handshake: ${err instanceof Error ? err.message : 'invalid token'}`,
        );
        next(new Error('Unauthorized'));
      }
    });
  }

  async handleConnection(client: AuthenticatedSocket): Promise<void> {
    const user = client.data.user;
    if (!user) {
      client.disconnect(true);
      return;
    }

    if (canAccessLiveMap(user.role)) {
      await client.join(LIVE_MAP_ROOM);
    }
  }

  @SubscribeMessage('live-map:subscribe')
  async handleLiveMapSubscribe(
    @ConnectedSocket() client: AuthenticatedSocket,
  ): Promise<{ ok: boolean; code?: 'FORBIDDEN' }> {
    const user = client.data.user;
    if (!canAccessLiveMap(user?.role)) {
      client.emit('ws_error', {
        code: 'FORBIDDEN',
        message: 'Only ADMIN or CS can subscribe to live-map',
      });
      return { ok: false, code: 'FORBIDDEN' };
    }

    await client.join(LIVE_MAP_ROOM);
    return { ok: true };
  }

  @SubscribeMessage('location:ping')
  async handleLocationPing(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() payload: unknown,
  ): Promise<LocationPingAckDto> {
    const user = client.data.user;
    if (!user || user.role !== Role.TECHNICIAN) {
      return { ok: false, code: 'FORBIDDEN' };
    }

    const parsed = locationPingSchema.safeParse(payload);
    if (!parsed.success) {
      return { ok: false, code: 'INVALID_PAYLOAD' };
    }

    const result = await this.trackingService.ingestPing(user.userId, parsed.data);
    if (!result.ok) {
      return { ok: false, code: result.code };
    }

    this.server.to(LIVE_MAP_ROOM).emit('live-map:update', result.broadcast);
    return { ok: true, serverReceivedAt: result.serverReceivedAt };
  }
}
