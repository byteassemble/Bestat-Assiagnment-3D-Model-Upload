'use client';

import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  AlertCircle,
  Calendar,
  Download,
  ExternalLink,
  FileText,
  HardDrive,
  Image as ImageIcon,
  RefreshCw,
  Workflow,
} from 'lucide-react';
import { fetchModel, fileAbsoluteUrl, rerunJob } from '@/lib/api';
import { getJobsSocket } from '@/lib/socket';
import type { JobDto, JobEvent, JobStatus } from '@app/shared';
import { SOCKET_EVENT_JOB_UPDATED } from '@app/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';

function StatusBadge({ status }: { status: JobStatus }) {
  const map: Record<
    JobStatus,
    { label: string; variant: 'success' | 'info' | 'destructive' | 'muted' }
  > = {
    succeeded: { label: 'Succeeded', variant: 'success' },
    running: { label: 'Running', variant: 'info' },
    failed: { label: 'Failed', variant: 'destructive' },
    queued: { label: 'Queued', variant: 'muted' },
  };
  const { label, variant } = map[status];
  return <Badge variant={variant}>{label}</Badge>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export function ModelDetail({ modelId }: { modelId: string }) {
  const qc = useQueryClient();
  const { data: model, isLoading, error } = useQuery({
    queryKey: ['model', modelId],
    queryFn: () => fetchModel(modelId),
  });

  useEffect(() => {
    const socket = getJobsSocket();
    const join = () => socket.emit('subscribe', { modelId });
    if (socket.connected) join();
    else socket.once('connect', join);

    const handler = (event: JobEvent) => {
      if (event.modelId === modelId) {
        qc.invalidateQueries({ queryKey: ['model', modelId] });
        qc.invalidateQueries({ queryKey: ['models'] });
        if (event.status === 'succeeded') {
          toast.success(
            `${event.type === 'stl-convert' ? 'STL conversion' : 'Thumbnail'} ready`,
          );
        } else if (event.status === 'failed') {
          toast.error(
            `${event.type === 'stl-convert' ? 'STL conversion' : 'Thumbnail'} failed`,
            { description: event.error ?? undefined },
          );
        }
      }
    };
    socket.on(SOCKET_EVENT_JOB_UPDATED, handler);
    return () => {
      socket.emit('unsubscribe', { modelId });
      socket.off(SOCKET_EVENT_JOB_UPDATED, handler);
    };
  }, [modelId, qc]);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (error || !model) {
    return (
      <Card className="border-destructive/40">
        <CardHeader className="flex flex-row items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 text-destructive" />
          <div>
            <CardTitle>Failed to load model</CardTitle>
            <CardDescription>
              {(error as Error | null)?.message ?? 'Unknown error'}
            </CardDescription>
          </div>
        </CardHeader>
      </Card>
    );
  }

  const stl = model.jobs.find((j) => j.type === 'stl-convert');
  const thumb = model.jobs.find((j) => j.type === 'thumbnail');

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{model.name}</h1>
          <p className="text-sm text-muted-foreground">
            Uploaded {new Date(model.createdAt).toLocaleString()}
          </p>
        </div>
        <Badge variant="outline" className="font-mono text-[10px]">
          {model.id.slice(0, 8)}
        </Badge>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <FileText className="h-4 w-4" /> Metadata
          </CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <MetaRow icon={<HardDrive className="h-3.5 w-3.5" />} label="Original filename" value={model.originalFilename} />
            <MetaRow icon={<HardDrive className="h-3.5 w-3.5" />} label="Size" value={formatBytes(model.sizeBytes)} />
            <MetaRow icon={<FileText className="h-3.5 w-3.5" />} label="Mime type" value={model.mimeType} />
            <MetaRow icon={<Calendar className="h-3.5 w-3.5" />} label="Created" value={new Date(model.createdAt).toLocaleString()} />
            <div className="sm:col-span-2">
              <dt className="mb-1 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <ExternalLink className="h-3.5 w-3.5" /> File URI
              </dt>
              <dd>
                <a
                  className="break-all text-sm text-primary underline-offset-4 hover:underline"
                  href={fileAbsoluteUrl(model.fileUri)!}
                  target="_blank"
                  rel="noreferrer"
                >
                  {model.fileUri}
                </a>
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      {stl && (
        <JobCard
          modelId={modelId}
          job={stl}
          title="STL Conversion"
          description="Converts the uploaded GLB to a binary STL file."
          icon={<Workflow className="h-4 w-4" />}
          downloadLabel="Download STL"
        />
      )}

      {thumb && (
        <JobCard
          modelId={modelId}
          job={thumb}
          title="Thumbnail"
          description="Rasterizes a 512×512 PNG preview from the model."
          icon={<ImageIcon className="h-4 w-4" />}
          downloadLabel="Open PNG"
          renderExtra={(j) =>
            j.status === 'succeeded' && j.outputUri ? (
              <div className="overflow-hidden rounded-lg border border-border bg-muted/30">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  className="block max-h-80 w-full object-contain"
                  src={fileAbsoluteUrl(j.outputUri)!}
                  alt="thumbnail"
                />
              </div>
            ) : null
          }
        />
      )}
    </div>
  );
}

function MetaRow({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div>
      <dt className="mb-0.5 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {icon}
        {label}
      </dt>
      <dd className="truncate text-sm text-foreground" title={value}>
        {value}
      </dd>
    </div>
  );
}

function JobCard({
  modelId,
  job,
  title,
  description,
  icon,
  downloadLabel,
  renderExtra,
}: {
  modelId: string;
  job: JobDto;
  title: string;
  description: string;
  icon: React.ReactNode;
  downloadLabel: string;
  renderExtra?: (job: JobDto) => React.ReactNode;
}) {
  const qc = useQueryClient();
  const onRerun = async () => {
    try {
      await rerunJob(modelId, job.type);
      qc.invalidateQueries({ queryKey: ['model', modelId] });
      toast.success('Job re-queued');
    } catch (e) {
      toast.error('Failed to re-queue job', { description: (e as Error).message });
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2 text-base">
            {icon} {title}
          </CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
        <StatusBadge status={job.status as JobStatus} />
      </CardHeader>
      <Separator />
      <CardContent className="pt-6">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="text-muted-foreground">Attempts:</span>
          <span className="font-medium">{job.attempts}</span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {job.status === 'succeeded' && job.outputUri && (
              <Button asChild variant="outline" size="sm">
                <a href={fileAbsoluteUrl(job.outputUri)!} target="_blank" rel="noreferrer">
                  <Download className="h-3.5 w-3.5" /> {downloadLabel}
                </a>
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={onRerun}
              disabled={job.status === 'running'}
            >
              <RefreshCw className="h-3.5 w-3.5" /> Rerun
            </Button>
          </div>
        </div>
        {job.error && (
          <div className="mt-4 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="break-words">{job.error}</p>
          </div>
        )}
        {renderExtra && <div className="mt-5">{renderExtra(job)}</div>}
      </CardContent>
    </Card>
  );
}
