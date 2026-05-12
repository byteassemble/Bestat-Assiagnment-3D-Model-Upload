import { Global, Module, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { JobType } from '@app/shared';
import { QueueProducerService } from './queue.producer';
import { createRedisConnection } from './redis.factory';

export const QUEUE_NAMES: Record<JobType, string> = {
  'stl-convert': 'stl-convert',
  thumbnail: 'thumbnail',
};

function createRedis() {
  return createRedisConnection({ maxRetriesPerRequest: null });
}

@Global()
@Module({
  providers: [
    {
      provide: 'REDIS_CONNECTION',
      useFactory: () => createRedis(),
    },
    {
      provide: 'REDIS_SUBSCRIBER',
      useFactory: () => createRedis(),
    },
    {
      provide: 'QUEUE_STL',
      useFactory: (connection: IORedis) =>
        new Queue(QUEUE_NAMES['stl-convert'], { connection }),
      inject: ['REDIS_CONNECTION'],
    },
    {
      provide: 'QUEUE_THUMBNAIL',
      useFactory: (connection: IORedis) =>
        new Queue(QUEUE_NAMES.thumbnail, { connection }),
      inject: ['REDIS_CONNECTION'],
    },
    QueueProducerService,
  ],
  exports: ['REDIS_CONNECTION', 'REDIS_SUBSCRIBER', 'QUEUE_STL', 'QUEUE_THUMBNAIL', QueueProducerService],
})
export class QueueModule implements OnModuleDestroy {
  async onModuleDestroy() {
    // closed by Nest lifecycle
  }
}
