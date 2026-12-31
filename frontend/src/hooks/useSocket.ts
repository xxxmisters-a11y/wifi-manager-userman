'use client';

import { useEffect, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { getAccessToken } from '@/lib/api';
import { useAuthStore } from '@/store/auth';

let socket: Socket | null = null;

/**
 * Socket.IO connection untuk real-time chat.
 * Koneksi langsung ke backend (bukan proxy) karena WebSocket tidak lewat rewrite.
 * Tersambung otomatis saat user login, putus saat logout.
 */
export function useSocket(): Socket | null {
  const { user, isAuthenticated } = useAuthStore();
  // Disimpan sebagai state agar komponen memakai ulang saat koneksi siap,
  // bukan hanya setelah render berikutnya kebetulan terjadi.
  const [activeSocket, setActiveSocket] = useState<Socket | null>(null);

  useEffect(() => {
    const token = getAccessToken();
    if (!isAuthenticated || !user || !token) {
      setActiveSocket(null);
      return;
    }

    // Hindari koneksi dobel
    if (socket?.connected || socket) {
      setActiveSocket(socket);
      return;
    }

    const backendUrl = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:3050';

    const s = io(backendUrl, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 2000,
    });

    s.on('connect', () => {
      console.log('[WS] Connected:', s.id);
    });

    s.on('disconnect', (reason) => {
      console.log('[WS] Disconnected:', reason);
    });

    socket = s;
    setActiveSocket(s);

    return () => {
      s.disconnect();
      socket = null;
      setActiveSocket(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, user?.id]);

  return activeSocket;
}

/** Ambil instance socket global (untuk emit dari luar hook) */
export function getSocket(): Socket | null {
  return socket;
}
