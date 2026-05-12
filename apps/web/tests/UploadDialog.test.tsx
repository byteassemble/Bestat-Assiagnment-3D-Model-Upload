import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { UploadDialog } from '../components/UploadDialog';

vi.mock('@/lib/api', () => ({
  uploadModel: vi.fn(async (file: File) => ({
    id: 'm1',
    name: file.name,
    originalFilename: file.name,
    fileUri: 'file://m1',
    mimeType: 'model/gltf-binary',
    sizeBytes: file.size,
    createdAt: new Date().toISOString(),
    jobs: [],
  })),
}));

import { uploadModel } from '@/lib/api';

describe('UploadDialog', () => {
  it('uploads a valid .glb file and calls onUploaded', async () => {
    const onUploaded = vi.fn();
    render(
      <UploadDialog open={true} onOpenChange={() => {}} onUploaded={onUploaded} />,
    );
    const input = document.querySelector('input[type=file]') as HTMLInputElement;
    const file = new File(['glb-bytes'], 'cube.glb', { type: 'model/gltf-binary' });
    Object.defineProperty(input, 'files', { value: [file] });
    fireEvent.change(input);

    await waitFor(() => {
      expect(screen.getByText('cube.glb')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^upload$/i }));

    await waitFor(() => {
      expect(uploadModel).toHaveBeenCalled();
      expect(onUploaded).toHaveBeenCalled();
    });
  });

  it('rejects non-glb files', () => {
    const onUploaded = vi.fn();
    render(
      <UploadDialog open={true} onOpenChange={() => {}} onUploaded={onUploaded} />,
    );
    const input = document.querySelector('input[type=file]') as HTMLInputElement;
    const file = new File(['x'], 'note.txt', { type: 'text/plain' });
    Object.defineProperty(input, 'files', { value: [file] });
    fireEvent.change(input);
    expect(screen.queryByText('note.txt')).not.toBeInTheDocument();
    expect(onUploaded).not.toHaveBeenCalled();
  });
});
