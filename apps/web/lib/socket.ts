'use client';
import { io, type Socket } from 'socket.io-client';
import { SOCKET_NAMESPACE_JOBS } from '@app/shared';
import { SOCKET_URL } from './api';

let socket: Socket | null = null;

export function getJobsSocket(): Socket {
  if (!socket) {
    socket = io(`${SOCKET_URL}${SOCKET_NAMESPACE_JOBS}`, {
      transports: ['websocket'],
      autoConnect: true,
    });
  }
  return socket;
}
