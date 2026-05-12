export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export const SOCKET_URL =
  process.env.NEXT_PUBLIC_SOCKET_URL ?? API_URL;

import type { ModelDto, ModelSummaryDto } from '@app/shared';

async function jsonOrThrow<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = '';
    try { detail = (await res.json()).message ?? ''; } catch { /* ignore */ }
    throw new Error(`${res.status} ${res.statusText}${detail ? `: ${detail}` : ''}`);
  }
  return (await res.json()) as T;
}

export async function fetchModels(): Promise<ModelSummaryDto[]> {
  return jsonOrThrow(await fetch(`${API_URL}/api/models`, { cache: 'no-store' }));
}

export async function fetchModel(id: string): Promise<ModelDto> {
  return jsonOrThrow(await fetch(`${API_URL}/api/models/${id}`, { cache: 'no-store' }));
}

export async function uploadModel(
  file: File,
  onProgress?: (pct: number) => void,
): Promise<ModelDto> {
  return new Promise<ModelDto>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const form = new FormData();
    form.append('file', file);
    xhr.open('POST', `${API_URL}/api/models`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress((e.loaded / e.total) * 100);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try { resolve(JSON.parse(xhr.responseText) as ModelDto); }
        catch (e) { reject(e); }
      } else {
        let msg = `${xhr.status} ${xhr.statusText}`;
        try { msg = JSON.parse(xhr.responseText).message ?? msg; } catch { /* ignore */ }
        reject(new Error(msg));
      }
    };
    xhr.onerror = () => reject(new Error('Network error'));
    xhr.send(form);
  });
}

export async function rerunJob(modelId: string, type: string): Promise<void> {
  const res = await fetch(`${API_URL}/api/models/${modelId}/jobs/${type}/rerun`, {
    method: 'POST',
  });
  if (!res.ok) throw new Error(`Rerun failed: ${res.status}`);
}

export function fileAbsoluteUrl(uri: string | null | undefined): string | null {
  if (!uri) return null;
  if (uri.startsWith('http')) return uri;
  return `${API_URL}${uri}`;
}
