'use client';

import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { FileUp, Upload as UploadIcon, X } from 'lucide-react';
import { uploadModel } from '@/lib/api';
import type { ModelDto } from '@app/shared';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export function UploadDialog({
  open,
  onOpenChange,
  onUploaded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUploaded: (model: ModelDto) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const reset = () => {
    setFile(null);
    setProgress(0);
    setUploading(false);
    setDragActive(false);
  };

  const handleClose = (next: boolean) => {
    if (uploading) return;
    if (!next) reset();
    onOpenChange(next);
  };

  const pickFile = (f: File | null) => {
    if (!f) return;
    if (!f.name.toLowerCase().endsWith('.glb')) {
      toast.error('Only .glb files are supported.');
      return;
    }
    setFile(f);
  };

  const handleSubmit = async () => {
    if (!file) return;
    setUploading(true);
    try {
      const model = await uploadModel(file, (pct) => setProgress(pct));
      toast.success('Model uploaded', { description: file.name });
      onUploaded(model);
      reset();
    } catch (e) {
      toast.error('Upload failed', { description: (e as Error).message });
    } finally {
      setUploading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Upload 3D Model</DialogTitle>
          <DialogDescription>
            Drag a .glb file or browse to upload. STL conversion and thumbnail rendering will run
            automatically.
          </DialogDescription>
        </DialogHeader>

        <div
          role="button"
          tabIndex={0}
          onClick={() => !uploading && inputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click();
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (!uploading) setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            if (uploading) return;
            const dropped = e.dataTransfer.files?.[0];
            pickFile(dropped ?? null);
          }}
          className={cn(
            'flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border bg-muted/30 px-6 py-10 text-center text-sm transition-colors',
            'hover:border-primary/50 hover:bg-accent/50 cursor-pointer',
            dragActive && 'border-primary bg-primary/5',
            uploading && 'cursor-not-allowed opacity-60',
          )}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".glb,model/gltf-binary"
            className="sr-only"
            onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
            disabled={uploading}
          />
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
            <FileUp className="h-5 w-5" />
          </div>
          {file ? (
            <div className="flex flex-col items-center gap-1">
              <p className="font-medium text-foreground">{file.name}</p>
              <p className="text-xs text-muted-foreground">{formatBytes(file.size)}</p>
              {!uploading && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-1 h-7"
                  onClick={(e) => {
                    e.stopPropagation();
                    reset();
                  }}
                >
                  <X className="h-3.5 w-3.5" /> Remove
                </Button>
              )}
            </div>
          ) : (
            <>
              <p className="font-medium text-foreground">
                Drop your .glb file here, or click to browse
              </p>
              <p className="text-xs text-muted-foreground">
                Binary glTF only · up to 100 MB
              </p>
            </>
          )}
        </div>

        {uploading && (
          <div className="space-y-1.5">
            <Progress value={progress} />
            <p className="text-xs text-muted-foreground">{progress.toFixed(0)}% uploaded</p>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => handleClose(false)} disabled={uploading}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={!file || uploading}>
            <UploadIcon className="h-4 w-4" />
            {uploading ? 'Uploading…' : 'Upload'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
