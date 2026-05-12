import { BadRequestException, Injectable } from '@nestjs/common';
import { openSync, readSync, closeSync, unlinkSync } from 'fs';
import { PrismaService } from '../prisma/prisma.module';
import { StorageService } from '../storage/storage.service';
import { JobsService } from '../jobs/jobs.service';
import { JobDto, ModelDto, ModelSummaryDto, JobType, JobStatus } from '@app/shared';

const GLB_MAGIC = 0x46546c67; // "glTF" little-endian

@Injectable()
export class ModelsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly jobsService: JobsService,
  ) {}

  async list(): Promise<ModelSummaryDto[]> {
    const models = await this.prisma.model.findMany({
      orderBy: { createdAt: 'desc' },
      include: { jobs: { select: { type: true, status: true } } },
    });
    return models.map((m) => ({
      id: m.id,
      name: m.name,
      createdAt: m.createdAt.toISOString(),
      sizeBytes: m.sizeBytes,
      jobs: m.jobs.map((j) => ({
        type: j.type as JobType,
        status: j.status as JobStatus,
      })),
    }));
  }

  async getById(id: string): Promise<ModelDto | null> {
    const m = await this.prisma.model.findUnique({
      where: { id },
      include: { jobs: { orderBy: { type: 'asc' } } },
    });
    if (!m) return null;
    return {
      id: m.id,
      name: m.name,
      originalFilename: m.originalFilename,
      fileUri: m.fileUri,
      sizeBytes: m.sizeBytes,
      mimeType: m.mimeType,
      createdAt: m.createdAt.toISOString(),
      updatedAt: m.updatedAt.toISOString(),
      jobs: m.jobs.map((j) => this.toJobDto(j)),
    };
  }

  async createFromUpload(file: Express.Multer.File): Promise<ModelDto> {
    if (!this.isGlbFile(file.path)) {
      try { unlinkSync(file.path); } catch { /* ignore */ }
      throw new BadRequestException('Uploaded file is not a valid GLB');
    }

    const name = file.originalname.replace(/\.glb$/i, '');
    const publicUri = this.storage.toPublicUri(file.path);

    const model = await this.prisma.model.create({
      data: {
        name: name || 'Untitled',
        originalFilename: file.originalname,
        fileUri: publicUri,
        sizeBytes: file.size,
        mimeType: file.mimetype || 'model/gltf-binary',
        jobs: {
          create: [
            { type: 'stl-convert', status: 'queued' },
            { type: 'thumbnail', status: 'queued' },
          ],
        },
      },
      include: { jobs: true },
    });

    for (const job of model.jobs) {
      await this.jobsService.enqueue(model.id, job.id, job.type as JobType);
    }

    return {
      id: model.id,
      name: model.name,
      originalFilename: model.originalFilename,
      fileUri: model.fileUri,
      sizeBytes: model.sizeBytes,
      mimeType: model.mimeType,
      createdAt: model.createdAt.toISOString(),
      updatedAt: model.updatedAt.toISOString(),
      jobs: model.jobs.map((j) => this.toJobDto(j)),
    };
  }

  private toJobDto(j: {
    id: string; modelId: string; type: string; status: string;
    outputUri: string | null; error: string | null; attempts: number;
    startedAt: Date | null; finishedAt: Date | null;
    createdAt: Date; updatedAt: Date;
  }): JobDto {
    return {
      id: j.id,
      modelId: j.modelId,
      type: j.type as JobType,
      status: j.status as JobStatus,
      outputUri: j.outputUri,
      error: j.error,
      attempts: j.attempts,
      startedAt: j.startedAt?.toISOString() ?? null,
      finishedAt: j.finishedAt?.toISOString() ?? null,
      createdAt: j.createdAt.toISOString(),
      updatedAt: j.updatedAt.toISOString(),
    };
  }

  private isGlbFile(path: string): boolean {
    let fd: number | null = null;
    try {
      fd = openSync(path, 'r');
      const buf = Buffer.alloc(4);
      const n = readSync(fd, buf, 0, 4, 0);
      if (n < 4) return false;
      return buf.readUInt32LE(0) === GLB_MAGIC;
    } catch {
      return false;
    } finally {
      if (fd !== null) try { closeSync(fd); } catch { /* ignore */ }
    }
  }
}
