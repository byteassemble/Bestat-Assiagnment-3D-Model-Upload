import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ModelList } from '../components/ModelList';
import type { ModelSummaryDto } from '@app/shared';

describe('ModelList', () => {
  it('renders empty state', () => {
    render(<ModelList models={[]} selectedId={null} onSelect={() => {}} />);
    expect(screen.getByText(/No models yet/i)).toBeInTheDocument();
  });

  it('renders items and handles selection', () => {
    const models: ModelSummaryDto[] = [
      {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'Cube',
        createdAt: new Date().toISOString(),
        sizeBytes: 2048,
        jobs: [
          { type: 'stl-convert', status: 'succeeded' },
          { type: 'thumbnail', status: 'succeeded' },
        ],
      },
    ];
    const onSelect = vi.fn();
    render(<ModelList models={models} selectedId={null} onSelect={onSelect} />);
    const item = screen.getByText('Cube');
    expect(item).toBeInTheDocument();
    fireEvent.click(item);
    expect(onSelect).toHaveBeenCalledWith(models[0].id);
    expect(screen.getByText('succeeded')).toBeInTheDocument();
  });

  it('shows failed badge when any job failed', () => {
    const models: ModelSummaryDto[] = [{
      id: 'a', name: 'X', createdAt: new Date().toISOString(), sizeBytes: 1,
      jobs: [
        { type: 'stl-convert', status: 'failed' },
        { type: 'thumbnail', status: 'succeeded' },
      ],
    }];
    render(<ModelList models={models} selectedId={null} onSelect={() => {}} />);
    expect(screen.getByText('failed')).toBeInTheDocument();
  });
});
