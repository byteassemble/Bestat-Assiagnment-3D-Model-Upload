import { Inject, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import type IORedis from 'ioredis';
import {
  JobEvent,
  REDIS_CHANNEL_JOB_EVENTS,
  SOCKET_EVENT_JOB_UPDATED,
  SOCKET_NAMESPACE_JOBS,
} from '@app/shared';

const corsOrigin = (process.env.CORS_ORIGIN ?? 'http://localhost:3000')
  .split(',')
  .map((s) => s.trim());

@WebSocketGateway({
  namespace: SOCKET_NAMESPACE_JOBS,
  cors: { origin: corsOrigin, credentials: true },
})
export class JobsGateway implements OnGatewayInit, OnModuleInit, OnModuleDestroy {
  @WebSocketServer() server!: Server;
  private readonly logger = new Logger(JobsGateway.name);

  constructor(@Inject('REDIS_SUBSCRIBER') private readonly subscriber: IORedis) {}

  afterInit() {
    this.logger.log(`Socket.IO namespace ${SOCKET_NAMESPACE_JOBS} ready`);
  }

  async onModuleInit() {
    await this.subscriber.subscribe(REDIS_CHANNEL_JOB_EVENTS);
    this.subscriber.on('message', (channel, message) => {
      if (channel !== REDIS_CHANNEL_JOB_EVENTS) return;
      try {
        const event = JSON.parse(message) as JobEvent;
        this.server
          .to(`model:${event.modelId}`)
          .emit(SOCKET_EVENT_JOB_UPDATED, event);
        this.server.emit(SOCKET_EVENT_JOB_UPDATED, event);
      } catch (err) {
        this.logger.warn(`Bad job-event payload: ${(err as Error).message}`);
      }
    });
  }

  async onModuleDestroy() {
    try {
      await this.subscriber.unsubscribe(REDIS_CHANNEL_JOB_EVENTS);
    } catch {
      // ignore
    }
  }

  @SubscribeMessage('subscribe')
  onSubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { modelId: string },
  ) {
    if (body?.modelId) client.join(`model:${body.modelId}`);
    return { ok: true };
  }

  @SubscribeMessage('unsubscribe')
  onUnsubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { modelId: string },
  ) {
    if (body?.modelId) client.leave(`model:${body.modelId}`);
    return { ok: true };
  }
}
