import { isAbsolute, resolve } from 'path';

/**
 * Resolve STORAGE_DIR against the repo root (one level above `apps/<x>`),
 * so the API and worker share the same on-disk storage location regardless
 * of which app is running.
 */
export function resolveStorageRoot(): string {
  const raw = process.env.STORAGE_DIR ?? './storage';
  if (isAbsolute(raw)) return raw;
  // process.cwd() is the app dir (apps/api or apps/worker); repo root is two levels up.
  const repoRoot = resolve(process.cwd(), '..', '..');
  return resolve(repoRoot, raw);
}
