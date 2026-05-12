import { Global, Module } from '@nestjs/common';
import { resolveStorageRoot } from './storage-root';
import { StorageService } from './storage.service';

@Global()
@Module({
  providers: [
    {
      provide: 'STORAGE_DIR',
      useFactory: () => resolveStorageRoot(),
    },
    StorageService,
  ],
  exports: [StorageService, 'STORAGE_DIR'],
})
export class StorageModule {}
