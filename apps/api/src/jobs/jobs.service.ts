import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.module';
import { QueueProducerService } from '../queue/queue.producer';
import { JobType } from '@app/shared';

@Injectable()
export class JobsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly producer: QueueProducerService,
  ) {}

  async enqueue(modelId: string, jobId: string, type: JobType): Promise<void> {
    await this.producer.enqueue(type, { modelId, jobId });
  }

  async rerun(modelId: string, type: JobType): Promise<void> {
    const job = await this.prisma.job.findFirst({ where: { modelId, type } });
    if (!job) throw new NotFoundException(`Job not found: ${type}`);
    const updated = await this.prisma.job.update({
      where: { id: job.id },
      data: {
        status: 'queued',
        error: null,
        outputUri: null,
        startedAt: null,
        finishedAt: null,
      },
    });
    await this.producer.enqueue(type, { modelId, jobId: updated.id });
  }
}
