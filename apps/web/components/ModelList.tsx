'use client';

import type { ModelSummaryDto, JobStatus } from '@app/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import { Box, CheckCircle2, Clock, Loader2, XCircle } from 'lucide-react';

function aggregateStatus(jobs: ModelSummaryDto['jobs']): JobStatus {
  if (jobs.some((j) => j.status === 'failed')) return 'failed';
  if (jobs.some((j) => j.status === 'running' || j.status === 'queued')) return 'running';
  if (jobs.length > 0 && jobs.every((j) => j.status === 'succeeded')) return 'succeeded';
  return 'queued';
}

function StatusBadge({ status }: { status: JobStatus }) {
  switch (status) {
    case 'succeeded':
      return (
        <Badge variant="success" className="gap-1">
          <CheckCircle2 className="h-3 w-3" /> succeeded
        </Badge>
      );
    case 'running':
      return (
        <Badge variant="info" className="gap-1">
          <Loader2 className="h-3 w-3 animate-spin" /> processing
        </Badge>
      );
    case 'failed':
      return (
        <Badge variant="destructive" className="gap-1">
          <XCircle className="h-3 w-3" /> failed
        </Badge>
      );
    default:
      return (
        <Badge variant="muted" className="gap-1">
          <Clock className="h-3 w-3" /> queued
        </Badge>
      );
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function ModelList({
  models,
  selectedId,
  onSelect,
}: {
  models: ModelSummaryDto[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  if (models.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-sm text-muted-foreground">
        <Box className="mb-3 h-10 w-10 text-muted-foreground/40" />
        <p className="font-medium text-foreground">No models yet</p>
        <p className="mt-1">Upload a GLB file to get started.</p>
      </div>
    );
  }

  return (
    <ScrollArea className="flex-1">
      <ul className="flex flex-col gap-1 p-2">
        {models.map((m) => {
          const status = aggregateStatus(m.jobs);
          const selected = selectedId === m.id;
          return (
            <li key={m.id}>
              <Button
                variant="ghost"
                onClick={() => onSelect(m.id)}
                className={cn(
                  'h-auto w-full justify-start gap-3 rounded-lg p-3 text-left',
                  selected && 'bg-accent text-accent-foreground',
                )}
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                  <Box className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium">{m.name}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {formatBytes(m.sizeBytes)} · {new Date(m.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <StatusBadge status={status} />
              </Button>
            </li>
          );
        })}
      </ul>
    </ScrollArea>
  );
}
