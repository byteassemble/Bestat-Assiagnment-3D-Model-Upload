import 'reflect-metadata';
import * as dotenv from 'dotenv';
import { resolve as resolvePath } from 'path';
// Load .env from repo root, parent, and cwd.
dotenv.config({ path: resolvePath(process.cwd(), '../../.env') });
dotenv.config({ path: resolvePath(process.cwd(), '../.env') });
dotenv.config({ path: resolvePath(process.cwd(), '.env') });
dotenv.config();

import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join, resolve } from 'path';
import { mkdirSync } from 'fs';
import { AppModule } from './app.module';
import { resolveStorageRoot } from './storage/storage-root';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: false,
  });

  const corsOrigin = (process.env.CORS_ORIGIN ?? 'http://localhost:3000')
    .split(',')
    .map((s) => s.trim());

  app.enableCors({ origin: corsOrigin, credentials: true });
  app.setGlobalPrefix('api', { exclude: ['files/(.*)'] });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: false,
      transform: true,
    }),
  );

  const storageDir = resolveStorageRoot();
  mkdirSync(join(storageDir, 'models'), { recursive: true });
  mkdirSync(join(storageDir, 'stl'), { recursive: true });
  mkdirSync(join(storageDir, 'thumbnails'), { recursive: true });

  app.useStaticAssets(storageDir, { prefix: '/files/' });

  const port = Number(process.env.API_PORT ?? 4000);
  await app.listen(port, '0.0.0.0');
  Logger.log(`API listening on http://localhost:${port}`, 'Bootstrap');
}

bootstrap().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});
