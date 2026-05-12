'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Box, Boxes, Plus } from 'lucide-react';
import { fetchModels } from '@/lib/api';
import { ModelList } from '@/components/ModelList';
import { ModelDetail } from '@/components/ModelDetail';
import { UploadDialog } from '@/components/UploadDialog';
import { useJobEvents } from '@/components/useJobEvents';
import { ThemeToggle } from '@/components/ThemeToggle';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';

export default function HomePage() {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showUpload, setShowUpload] = useState(false);
  const qc = useQueryClient();

  const { data: models = [], isLoading } = useQuery({
    queryKey: ['models'],
    queryFn: fetchModels,
  });

  useJobEvents((event) => {
    qc.invalidateQueries({ queryKey: ['models'] });
    qc.invalidateQueries({ queryKey: ['model', event.modelId] });
  });

  return (
    <div className="grid h-screen grid-cols-[320px_1fr] bg-background">
      <aside className="flex h-screen flex-col border-r border-border bg-card">
        <div className="flex items-center justify-between gap-2 px-4 py-3.5">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Boxes className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-sm font-semibold leading-none">3D Models</h1>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {models.length} {models.length === 1 ? 'model' : 'models'}
              </p>
            </div>
          </div>
          <ThemeToggle />
        </div>
        <Separator />
        <div className="p-2">
          <Button className="w-full justify-start gap-2" onClick={() => setShowUpload(true)}>
            <Plus className="h-4 w-4" /> Upload model
          </Button>
        </div>
        <Separator />
        {isLoading ? (
          <div className="space-y-2 p-2">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        ) : (
          <ModelList models={models} selectedId={selectedId} onSelect={setSelectedId} />
        )}
      </aside>

      <main className="h-screen overflow-y-auto">
        <div className="mx-auto max-w-4xl px-8 py-10">
          {selectedId ? (
            <ModelDetail modelId={selectedId} />
          ) : (
            <EmptyState onUpload={() => setShowUpload(true)} />
          )}
        </div>
      </main>

      <UploadDialog
        open={showUpload}
        onOpenChange={setShowUpload}
        onUploaded={(model) => {
          qc.invalidateQueries({ queryKey: ['models'] });
          setSelectedId(model.id);
          setShowUpload(false);
        }}
      />
    </div>
  );
}

function EmptyState({ onUpload }: { onUpload: () => void }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <Box className="h-8 w-8" />
      </div>
      <h2 className="mt-6 text-2xl font-semibold tracking-tight">Select a model</h2>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">
        Choose a model from the list, or upload a new GLB file to convert it to STL and generate a
        thumbnail.
      </p>
      <Button className="mt-6" onClick={onUpload}>
        <Plus className="h-4 w-4" /> Upload model
      </Button>
    </div>
  );
}
