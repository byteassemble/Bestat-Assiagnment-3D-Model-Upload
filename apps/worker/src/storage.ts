import { isAbsolute, join, resolve } from 'path';

export function storageRoot(): string {
  const raw = process.env.STORAGE_DIR ?? './storage';
  if (isAbsolute(raw)) return raw;
  const repoRoot = resolve(process.cwd(), '..', '..');
  return resolve(repoRoot, raw);
}

export function modelGlbPath(filename: string): string {
  return join(storageRoot(), 'models', filename);
}

export function stlPath(modelId: string): string {
  return join(storageRoot(), 'stl', `${modelId}.stl`);
}

export function thumbnailPath(modelId: string): string {
  return join(storageRoot(), 'thumbnails', `${modelId}.png`);
}

export function toPublicUri(absolutePath: string): string {
  const rel = absolutePath
    .replace(storageRoot(), '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
  return `/files/${rel}`;
}

/** Convert a stored public `/files/...` URI back to an absolute path. */
export function publicUriToAbsolute(publicUri: string): string {
  let rel = publicUri.replace(/^\/files\//, '');
  // Tolerate legacy "storage/" prefix.
  rel = rel.replace(/^storage\//, '');
  return join(storageRoot(), rel);
}
