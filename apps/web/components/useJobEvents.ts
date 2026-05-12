'use client';
import { useEffect } from 'react';
import { getJobsSocket } from '@/lib/socket';
import { SOCKET_EVENT_JOB_UPDATED, type JobEvent } from '@app/shared';

export function useJobEvents(handler: (event: JobEvent) => void) {
  useEffect(() => {
    const socket = getJobsSocket();
    socket.on(SOCKET_EVENT_JOB_UPDATED, handler);
    return () => {
      socket.off(SOCKET_EVENT_JOB_UPDATED, handler);
    };
  }, [handler]);
}
