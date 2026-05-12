import 'reflect-metadata';
import * as dotenv from 'dotenv';
import { resolve as resolvePath } from 'path';
dotenv.config({ path: resolvePath(process.cwd(), '../../.env') });
dotenv.config({ path: resolvePath(process.cwd(), '../.env') });
dotenv.config({ path: resolvePath(process.cwd(), '.env') });
dotenv.config();

import { Worker } from 'bullmq';
import IORedis from 'ioredis';
import { PrismaClient } from '@prisma/client';
import {
  JobEvent,
  JobType,
  REDIS_CHANNEL_JOB_EVENTS,
} from '@app/shared';
import { processStlJob } from './processors/stl.processor';
import { processThumbnailJob } from './processors/thumbnail.processor';
import { createRedisConnection } from './redis.factory';

const connection = createRedisConnection({ maxRetriesPerRequest: null });
const publisher = createRedisConnection();

const prisma = new PrismaClient();

interface JobPayload {
  modelId: string;
  jobId: string;
}

async function publishStatus(jobId: string) {
  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job) return;
  const event: JobEvent = {
    modelId: job.modelId,
    jobId: job.id,
    type: job.type as JobType,
    status: job.status as JobEvent['status'],
    outputUri: job.outputUri,
    error: job.error,
    updatedAt: job.updatedAt.toISOString(),
  };
  await publisher.publish(REDIS_CHANNEL_JOB_EVENTS, JSON.stringify(event));
}

async function runProcessor(
  payload: JobPayload,
  type: JobType,
  fn: (modelId: string) => Promise<string>,
) {
  const { jobId, modelId } = payload;
  console.log(`[${type}] start jobId=${jobId} modelId=${modelId}`);

  await prisma.job.update({
    where: { id: jobId },
    data: {
      status: 'running',
      startedAt: new Date(),
      error: null,
      attempts: { increment: 1 },
    },
  });
  await publishStatus(jobId);

  try {
    const outputUri = await fn(modelId);
    await prisma.job.update({
      where: { id: jobId },
      data: {
        status: 'succeeded',
        outputUri,
        finishedAt: new Date(),
      },
    });
    await publishStatus(jobId);
    console.log(`[${type}] done jobId=${jobId}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[${type}] failed jobId=${jobId}: ${message}`);
    await prisma.job.update({
      where: { id: jobId },
      data: {
        status: 'failed',
        error: message,
        finishedAt: new Date(),
      },
    });
    await publishStatus(jobId);
    throw err;
  }
}

const stlWorker = new Worker<JobPayload>(
  'stl-convert',
  async (job) => runProcessor(job.data, 'stl-convert', (modelId) => processStlJob(prisma, modelId)),
  { connection, concurrency: 2 },
);

const thumbWorker = new Worker<JobPayload>(
  'thumbnail',
  async (job) => runProcessor(job.data, 'thumbnail', (modelId) => processThumbnailJob(prisma, modelId)),
  { connection, concurrency: 2 },
);

stlWorker.on('ready', () => console.log('[stl-convert] worker ready'));
thumbWorker.on('ready', () => console.log('[thumbnail] worker ready'));
stlWorker.on('error', (e) => console.error('[stl-convert] error', e));
thumbWorker.on('error', (e) => console.error('[thumbnail] error', e));

async function shutdown() {
  console.log('Shutting down workers...');
  await Promise.allSettled([stlWorker.close(), thumbWorker.close()]);
  try {
    const { shutdownPuppeteerRenderer } = require('./processors/thumbnail.puppeteer') as typeof import('./processors/thumbnail.puppeteer');
    await shutdownPuppeteerRenderer();
  } catch {
    // not initialized — ignore.
  }
  await prisma.$disconnect();
  await connection.quit();
  await publisher.quit();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
