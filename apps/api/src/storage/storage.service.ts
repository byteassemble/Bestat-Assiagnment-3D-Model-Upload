import { Inject, Injectable } from '@nestjs/common';
import { join } from 'path';

@Injectable()
export class StorageService {
  constructor(@Inject('STORAGE_DIR') private readonly storageDir: string) {}

  get root(): string {
    return this.storageDir;
  }

  modelPath(filename: string): string {
    return join(this.storageDir, 'models', filename);
  }

  stlPath(modelId: string): string {
    return join(this.storageDir, 'stl', `${modelId}.stl`);
  }

  thumbnailPath(modelId: string): string {
    return join(this.storageDir, 'thumbnails', `${modelId}.png`);
  }

  /** Public URL path served via static /files/ route. */
  toPublicUri(absolutePath: string): string {
    const rel = absolutePath
      .replace(this.storageDir, '')
      .replace(/\\/g, '/')
      .replace(/^\/+/, '');
    return `/files/${rel}`;
  }
}
