import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import { randomUUID } from 'crypto';
import { ModelsService } from './models.service';
import { JobsService } from '../jobs/jobs.service';
import { resolveStorageRoot } from '../storage/storage-root';
import { JOB_TYPES, JobType } from '@app/shared';

const MAX_UPLOAD_BYTES = Number(process.env.MAX_UPLOAD_BYTES ?? 100 * 1024 * 1024);

@Controller('models')
export class ModelsController {
  constructor(
    private readonly modelsService: ModelsService,
    private readonly jobsService: JobsService,
  ) {}

  @Get()
  async list() {
    return this.modelsService.list();
  }

  @Get(':id')
  async get(@Param('id', new ParseUUIDPipe()) id: string) {
    const model = await this.modelsService.getById(id);
    if (!model) throw new NotFoundException('Model not found');
    return model;
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_UPLOAD_BYTES },
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          cb(null, join(resolveStorageRoot(), 'models'));
        },
        filename: (_req, file, cb) => {
          const ext = extname(file.originalname) || '.glb';
          cb(null, `${randomUUID()}${ext.toLowerCase()}`);
        },
      }),
      fileFilter: (_req, file, cb) => {
        const ok =
          file.originalname.toLowerCase().endsWith('.glb') ||
          file.mimetype === 'model/gltf-binary' ||
          file.mimetype === 'application/octet-stream';
        if (!ok) return cb(new BadRequestException('Only .glb files are accepted'), false);
        cb(null, true);
      },
    }),
  )
  async upload(@UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Missing file field');
    return this.modelsService.createFromUpload(file);
  }

  @Post(':id/jobs/:type/rerun')
  @HttpCode(HttpStatus.ACCEPTED)
  async rerun(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('type') type: string,
  ) {
    if (!(JOB_TYPES as string[]).includes(type)) {
      throw new BadRequestException(`Unknown job type: ${type}`);
    }
    const model = await this.modelsService.getById(id);
    if (!model) throw new NotFoundException('Model not found');
    await this.jobsService.rerun(id, type as JobType);
    return { ok: true };
  }
}
