import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { join } from 'path';
import { mkdirSync, writeFileSync, rmSync, existsSync } from 'fs';
import { randomUUID } from 'crypto';
import { ModelsController } from '../src/models/models.controller';
import { ModelsService } from '../src/models/models.service';
import { JobsService } from '../src/jobs/jobs.service';
import { StorageService } from '../src/storage/storage.service';
import { PrismaService } from '../src/prisma/prisma.module';
import { QueueProducerService } from '../src/queue/queue.producer';

const TEST_STORAGE = join(__dirname, '..', '.test-storage');

function buildMinimalGlb(): Buffer {
  // Minimal empty GLB (header + JSON + BIN).
  const json = JSON.stringify({
    asset: { version: '2.0' },
    scenes: [{ nodes: [] }],
    nodes: [],
    meshes: [],
    accessors: [],
    bufferViews: [],
    buffers: [{ byteLength: 0 }],
  });
  const jsonPadded = json + ' '.repeat((4 - (json.length % 4)) % 4);
  const jsonBuf = Buffer.from(jsonPadded, 'utf8');
  const total = 12 + 8 + jsonBuf.length + 8 + 0;
  const buf = Buffer.alloc(total);
  buf.writeUInt32LE(0x46546c67, 0); // magic
  buf.writeUInt32LE(2, 4);           // version
  buf.writeUInt32LE(total, 8);       // length
  buf.writeUInt32LE(jsonBuf.length, 12);
  buf.writeUInt32LE(0x4e4f534a, 16); // JSON
  jsonBuf.copy(buf, 20);
  buf.writeUInt32LE(0, 20 + jsonBuf.length);
  buf.writeUInt32LE(0x004e4942, 24 + jsonBuf.length); // BIN
  return buf;
}

// In-memory Prisma stub.
function makePrismaStub() {
  const models: any[] = [];
  const jobs: any[] = [];
  return {
    model: {
      findMany: async ({ orderBy: _o, include: _i }: any = {}) =>
        models.map((m) => ({ ...m, jobs: jobs.filter((j) => j.modelId === m.id) })),
      findUnique: async ({ where }: any) => {
        const m = models.find((x) => x.id === where.id);
        if (!m) return null;
        return { ...m, jobs: jobs.filter((j) => j.modelId === m.id) };
      },
      create: async ({ data }: any) => {
        const id = randomUUID();
        const now = new Date();
        const m = { id, ...data, createdAt: now, updatedAt: now };
        delete (m as any).jobs;
        models.push(m);
        const createdJobs = (data.jobs?.create ?? []).map((j: any) => ({
          id: randomUUID(), modelId: id, type: j.type, status: j.status, outputUri: null,
          error: null, attempts: 0, startedAt: null, finishedAt: null,
          createdAt: now, updatedAt: now,
        }));
        jobs.push(...createdJobs);
        return { ...m, jobs: createdJobs };
      },
    },
    job: {
      findFirst: async ({ where }: any) =>
        jobs.find((j) => j.modelId === where.modelId && j.type === where.type) ?? null,
      update: async ({ where, data }: any) => {
        const j = jobs.find((x) => x.id === where.id);
        if (!j) throw new Error('not found');
        Object.assign(j, data, { updatedAt: new Date() });
        return j;
      },
    },
    _state: { models, jobs },
  };
}

describe('Models API (e2e)', () => {
  let app: INestApplication;
  let prisma: any;
  let enqueued: Array<{ type: string; payload: any }>;

  beforeAll(async () => {
    process.env.STORAGE_DIR = TEST_STORAGE;
    mkdirSync(join(TEST_STORAGE, 'models'), { recursive: true });

    enqueued = [];
    prisma = makePrismaStub();

    const producer = { enqueue: async (type: string, payload: any) => { enqueued.push({ type, payload }); } };

    const moduleRef: TestingModule = await Test.createTestingModule({
      controllers: [ModelsController],
      providers: [
        ModelsService,
        JobsService,
        StorageService,
        { provide: 'STORAGE_DIR', useValue: TEST_STORAGE },
        { provide: PrismaService, useValue: prisma },
        { provide: QueueProducerService, useValue: producer },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    if (existsSync(TEST_STORAGE)) rmSync(TEST_STORAGE, { recursive: true, force: true });
  });

  it('GET /api/models returns []', async () => {
    const res = await request(app.getHttpServer()).get('/api/models');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('POST /api/models uploads a GLB, creates model + 2 jobs, enqueues them', async () => {
    const glb = buildMinimalGlb();
    const res = await request(app.getHttpServer())
      .post('/api/models')
      .attach('file', glb, { filename: 'cube.glb', contentType: 'model/gltf-binary' });
    expect(res.status).toBe(201);
    expect(res.body.name).toBe('cube');
    expect(res.body.jobs).toHaveLength(2);
    expect(res.body.jobs.map((j: any) => j.type).sort()).toEqual(['stl-convert', 'thumbnail']);
    expect(enqueued).toHaveLength(2);
  });

  it('POST /api/models rejects non-GLB files', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/models')
      .attach('file', Buffer.from('not a glb'), { filename: 'note.txt', contentType: 'text/plain' });
    expect(res.status).toBe(400);
  });

  it('GET /api/models/:id returns the uploaded model', async () => {
    const list = await request(app.getHttpServer()).get('/api/models');
    const id = list.body[0].id;
    const res = await request(app.getHttpServer()).get(`/api/models/${id}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(id);
    expect(res.body.jobs).toHaveLength(2);
  });

  it('GET /api/models/:id returns 404 for unknown id', async () => {
    const res = await request(app.getHttpServer()).get(`/api/models/00000000-0000-0000-0000-000000000000`);
    expect(res.status).toBe(404);
  });

  it('POST /api/models/:id/jobs/stl-convert/rerun re-enqueues', async () => {
    const list = await request(app.getHttpServer()).get('/api/models');
    const id = list.body[0].id;
    const before = enqueued.length;
    const res = await request(app.getHttpServer()).post(`/api/models/${id}/jobs/stl-convert/rerun`);
    expect(res.status).toBe(202);
    expect(enqueued.length).toBe(before + 1);
    expect(enqueued[enqueued.length - 1].type).toBe('stl-convert');
  });
});
