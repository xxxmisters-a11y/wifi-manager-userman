import { Server as HttpServer } from 'http';
import { Server as IoServer, Socket } from 'socket.io';
import { verifyAccessToken } from '../utils/jwt';
import { prisma } from './database';
import { logger } from '../utils/logger';

let io: IoServer | null = null;

/** Map socket.id → userId untuk tracking koneksi aktif */
const userSockets = new Map<string, Set<string>>();

/** Map userId → role (untuk deteksi admin online) */
const userRoles = new Map<string, string>();

/** Callback yang dipicu saat admin baru konek (dipasang chat-ai.service) */
let onAdminOnlineCb: (() => Promise<void> | void) | null = null;

export function setOnAdminOnline(cb: () => Promise<void> | void): void {
  onAdminOnlineCb = cb;
}

/**
 * Beri tahu semua partner percakapan user bahwa ia baru online/offline.
 * Dipakai untuk titik hijau status online di daftar percakapan.
 */
async function broadcastPresence(userId: string, online: boolean): Promise<void> {
  try {
    const convs = await prisma.chatConversation.findMany({
      where: { OR: [{ userAId: userId }, { userBId: userId }] },
      select: { userAId: true, userBId: true },
      take: 200,
    });
    const partners = new Set<string>();
    for (const c of convs) {
      const partnerId = c.userAId === userId ? c.userBId : c.userAId;
      if (partnerId && partnerId !== userId) partners.add(partnerId);
    }
    for (const partnerId of partners) {
      emitToUser(partnerId, 'chat:presence', { userId, online });
    }
  } catch (err) {
    logger.warn({ err }, '[WS] gagal menyiarkan presence');
  }
}

export function initSocketServer(httpServer: HttpServer): IoServer {
  io = new IoServer(httpServer, {
    cors: {
      origin: (origin, cb) => {
        // Izinkan frontend + portal (backend CORS sudah menangani origin list)
        cb(null, true);
      },
      credentials: true,
    },
  });

  // Middleware auth: verifikasi JWT dari handshake
  io.use((socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.headers?.authorization?.replace('Bearer ', '');
      if (!token) return next(new Error('Token tidak ditemukan'));
      const payload = verifyAccessToken(token);
      socket.data.userId = payload.sub;
      socket.data.role = payload.role;
      next();
    } catch {
      next(new Error('Token tidak valid'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const userId = socket.data.userId as string;
    console.log(`[WS] User ${userId} connected (${socket.id})`);

    // Track socket per user
    if (!userSockets.has(userId)) userSockets.set(userId, new Set());
    userSockets.get(userId)!.add(socket.id);
    userRoles.set(userId, socket.data.role as string);

    // Join personal room untuk notifikasi targeted
    socket.join(`user:${userId}`);

    // Beri tahu partner percakapan bahwa user ini baru online
    void broadcastPresence(userId, true);

    // Timer auto-stop indikator "sedang mengetik" per percakapan
    const typingTimers = new Map<string, NodeJS.Timeout>();
    const typingActive = new Set<string>();
    const typingParticipants = new Map<string, { userAId: string; userBId: string }>();

    const stopTyping = (conversationId: string, notify: boolean) => {
      const timer = typingTimers.get(conversationId);
      if (timer) clearTimeout(timer);
      typingTimers.delete(conversationId);
      const participantIds = typingParticipants.get(conversationId);
      typingParticipants.delete(conversationId);
      if (participantIds && typingActive.delete(conversationId) && notify) {
        emitTypingToPartner(conversationId, userId, false, participantIds.userAId, participantIds.userBId);
      }
    };

    socket.on(
      'chat:typing',
      async (payload: { conversationId?: unknown; isTyping?: unknown } | undefined) => {
        try {
          const conversationId = typeof payload?.conversationId === 'string' ? payload.conversationId : '';
          const isTyping = payload?.isTyping === true;
          if (!conversationId) return;

          // Identitas diambil dari JWT socket, bukan dari payload client
          const conv = await prisma.chatConversation.findUnique({
            where: { id: conversationId },
            select: { userAId: true, userBId: true },
          });
          if (!conv) return;
          if (conv.userAId !== userId && conv.userBId !== userId) return;

          if (isTyping) {
            const existing = typingTimers.get(conversationId);
            if (existing) clearTimeout(existing);
            // Teruskan SETIAP start (frontend sudah throttle 2 detik) supaya
            // penerima terus tahu lawan masih mengetik; typingActive hanya
            // menandai apakah stop perlu disiarkan.
            if (!typingActive.has(conversationId)) {
              typingActive.add(conversationId);
              typingParticipants.set(conversationId, { userAId: conv.userAId, userBId: conv.userBId });
            }
            emitTypingToPartner(conversationId, userId, true, conv.userAId, conv.userBId);
            // Jaring pengaman: tab ditutup tanpa event "stop" → indikator padam sendiri
            typingTimers.set(
              conversationId,
              setTimeout(() => stopTyping(conversationId, true), 6000)
            );
          } else {
            stopTyping(conversationId, true);
          }
        } catch (err) {
          logger.warn({ err }, '[WS] gagal memproses event chat:typing');
        }
      }
    );

    // Admin baru online → beri tahu pelanggan yang chat-nya ditangani AI
    if (socket.data.role === 'ADMIN') {
      const cb = onAdminOnlineCb;
      if (cb) setTimeout(() => { void Promise.resolve(cb()).catch(() => {}); }, 800);
    }

    socket.on('disconnect', () => {
      console.log(`[WS] User ${userId} disconnected (${socket.id})`);
      // Jangan tinggalkan indikator mengetik menggantung saat socket putus
      for (const conversationId of Array.from(typingTimers.keys())) {
        stopTyping(conversationId, true);
      }
      const sockets = userSockets.get(userId);
      if (sockets) {
        sockets.delete(socket.id);
        if (sockets.size === 0) {
          userSockets.delete(userId);
          userRoles.delete(userId);
          // Koneksi terakhir putus → partner melihat status offline
          void broadcastPresence(userId, false);
        }
      }
    });
  });

  return io;
}

export function getIo(): IoServer | null {
  return io;
}

/** Kirim event ke semua socket milik user tertentu */
export function emitToUser(userId: string, event: string, data: unknown): void {
  if (!io) return;
  io.to(`user:${userId}`).emit(event, data);
}

/** Kirim event ke kedua peserta percakapan */
export function emitToConversation(
  userAId: string,
  userBId: string,
  event: string,
  data: unknown
): void {
  emitToUser(userAId, event, data);
  emitToUser(userBId, event, data);
}

/**
 * Siarkan status "sedang mengetik" hanya ke lawan bicara.
 * Pengirim tidak menerima event miliknya sendiri.
 */
export function emitTypingToPartner(
  conversationId: string,
  senderId: string,
  isTyping: boolean,
  userAId?: string,
  userBId?: string
): void {
  if (!io) return;
  const emit = (conv: { userAId: string; userBId: string } | null) => {
    if (!conv) return;
    if (conv.userAId !== senderId && conv.userBId !== senderId) return;
    const partnerId = conv.userAId === senderId ? conv.userBId : conv.userAId;
    emitToUser(partnerId, 'chat:typing', { conversationId, userId: senderId, isTyping });
  };
  if (userAId && userBId) {
    emit({ userAId, userBId });
    return;
  }
  void prisma.chatConversation
    .findUnique({
      where: { id: conversationId },
      select: { userAId: true, userBId: true },
    })
    .then(emit)
    .catch(() => {});
}

/**
 * Siarkan status balasan otomatis (AI) ke kedua peserta.
 * Dipakai untuk menampilkan indikator "Asisten AI sedang mengetik".
 */
export function emitReplyStatus(
  conversationId: string,
  responder: 'AI' | 'ADMIN',
  isTyping: boolean,
  userAId?: string,
  userBId?: string
): void {
  if (userAId && userBId) {
    emitToConversation(userAId, userBId, 'chat:reply_status', {
      conversationId,
      responder,
      isTyping,
    });
    return;
  }
  if (!io) return;
  void prisma.chatConversation
    .findUnique({
      where: { id: conversationId },
      select: { userAId: true, userBId: true },
    })
    .then((conv) => {
      if (!conv) return;
      emitToConversation(conv.userAId, conv.userBId, 'chat:reply_status', {
        conversationId,
        responder,
        isTyping,
      });
    })
    .catch(() => {});
}

/** Ambil daftar userId yang sedang online */
export function getOnlineUserIds(): string[] {
  return Array.from(userSockets.keys());
}

/** Ambil daftar userId ADMIN yang sedang online (dashboard terbuka) */
export function getOnlineAdminIds(): string[] {
  return Array.from(userSockets.keys()).filter((id) => userRoles.get(id) === 'ADMIN');
}
