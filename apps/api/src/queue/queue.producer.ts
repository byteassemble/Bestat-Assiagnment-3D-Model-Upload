import { Inject, Injectable } from '@nestjs/common';
import { Queue } from 'bullmq';
import { JobType } from '@app/shared';

export interface EnqueueJobPayload {
  modelId: string;
  jobId: string;
}

@Injectable()
export class QueueProducerService {
  constructor(
    @Inject('QUEUE_STL') private readonly stlQueue: Queue,
    @Inject('QUEUE_THUMBNAIL') private readonly thumbnailQueue: Queue,
  ) {}

  async enqueue(type: JobType, payload: EnqueueJobPayload): Promise<void> {
    const queue = type === 'stl-convert' ? this.stlQueue : this.thumbnailQueue;
    // Don't set BullMQ jobId: it dedupes against retained completed/failed jobs and drops reruns.
    await queue.add(type, payload, {
      removeOnComplete: 100,
      removeOnFail: 100,
      attempts: 1,
    });
  }
}
