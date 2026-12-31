import { prisma } from '../config/database';
import { wahaService } from './waha.service';
import { logger } from '../utils/logger';
import { emitToConversation, emitTypingToPartner, getOnlineAdminIds, getOnlineUserIds } from '../config/socket';
import { AppError } from '../utils/AppError';
import { maybeAiAutoReply, setConversationMode } from './chat-ai.service';

/**
 * Aturan pasangan chat:
 * - customer ↔ admin, reseller ↔ admin, customer ↔ reseller
 * - admin boleh memulai dengan siapa pun; reseller↔reseller tidak boleh
 */
function pairAllowed(roleA: string, roleB: string): boolean {
  if (roleA === 'ADMIN' || roleB === 'ADMIN') return true;
  const roles = [roleA, roleB].sort();
  return roles[0] === 'CUSTOMER' && roles[1] === 'RESELLER';
}

/** lawan bicara dalam percakapan */
async function conversationWithPartner(convId: string, userId: string) {
  const conv = await prisma.chatConversation.findUnique({
    where: { id: convId },
    include: {
      userA: { select: { id: true, username: true, fullName: true, role: true, avatarUrl: true } },
      userB: { select: { id: true, username: true, fullName: true, role: true, avatarUrl: true } },
    },
  });
  if (!conv) throw new AppError('Percakapan tidak ditemukan', 404);
  if (conv.userAId !== userId && conv.userBId !== userId) {
    throw new AppError('Akses ditolak', 403);
  }
  const partner = conv.userAId === userId ? conv.userB : conv.userA;
  return { conv, partner };
}

// Kata-kata indikasi ketidakpuasan pelanggan (pencarian case-insensitive)
const FRUSTRATION_KEYWORDS = [
  'kecewa', 'marah', 'kesal', 'payah', 'buruk', 'penipuan', 'penipu',
  'jelek', 'parah banget', 'gak jelas', 'tidak jelas', 'lama banget',
  'lelet', 'lemot banget', 'putus terus', 'gagal terus', 'ga bisa sama sekali',
  'gak bisa sama sekali', 'tolong dong', 'tolong ini', 'segera atasi',
  'kapan perbaiki', 'kapan diperbaiki', 'mahal banget', 'boros',
];

/** Deteksi frustrasi dari pesan-pesan terakhir (keyword-based, gratis & instan) */
function detectFrustration(messages: Array<{ senderId: string; body: string }>, adminId: string): boolean {
  const userMsgs = messages
    .filter((m) => m.senderId !== adminId)
    .slice(-5)
    .map((m) => m.body.toLowerCase());
  if (userMsgs.length === 0) return false;
  const text = userMsgs.join(' ');
  return FRUSTRATION_KEYWORDS.some((kw) => text.includes(kw));
}

export const chatService = {
  /** Daftar user yang bisa diajak chat oleh user ini */
  async listPartners(userId: string, role: string) {
    const where: any =
      role === 'ADMIN'
        ? { id: { not: userId }, isActive: true }
        : role === 'RESELLER'
          ? { role: 'ADMIN', isActive: true }
          : { role: { in: ['ADMIN', 'RESELLER'] }, isActive: true };

    return prisma.user.findMany({
      where,
      select: { id: true, username: true, fullName: true, role: true, avatarUrl: true },
      orderBy: [{ role: 'asc' }, { username: 'asc' }],
      take: 200,
    });
  },

  /** Ambil / buat percakapan dengan partner */
  async getOrCreate(userId: string, role: string, partnerId: string) {
    if (userId === partnerId) throw new AppError('Tidak bisa chat dengan diri sendiri', 400);
    const partner = await prisma.user.findUnique({
      where: { id: partnerId },
      select: { id: true, username: true, fullName: true, role: true, avatarUrl: true, isActive: true },
    });
    if (!partner || !partner.isActive) throw new AppError('User tidak ditemukan', 404);
    if (!pairAllowed(role, partner.role)) {
      throw new AppError('Percakapan dengan role tersebut tidak didukung', 403);
    }

    // id terkecil selalu di userA agar pasangan unik
    const [userAId, userBId] = [userId, partnerId].sort();

    const conv = await prisma.chatConversation.upsert({
      where: { userAId_userBId: { userAId, userBId } },
      update: {},
      create: { userAId, userBId },
    });

    return { conversationId: conv.id, partner };
  },

  /** Daftar percakapan saya (dengan preview + jumlah belum dibaca) */
  async listConversations(userId: string) {
    const convs = await prisma.chatConversation.findMany({
      where: { OR: [{ userAId: userId }, { userBId: userId }] },
      include: {
        userA: { select: { id: true, username: true, fullName: true, role: true, avatarUrl: true } },
        userB: { select: { id: true, username: true, fullName: true, role: true, avatarUrl: true } },
      },
      orderBy: [{ lastMessageAt: 'desc' }, { createdAt: 'desc' }],
      take: 50,
    });

    const result = await Promise.all(
      convs.map(async (c) => {
        const partner = c.userAId === userId ? c.userB : c.userA;
        const unread = await prisma.chatMessage.count({
          where: {
            conversationId: c.id,
            senderId: { not: userId },
            readAt: null,
          },
        });

        // Sentimen: cek 5 pesan terakhir dari lawan bicara
        const recentMsgs = await prisma.chatMessage.findMany({
          where: { conversationId: c.id, senderId: { not: userId } },
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: { senderId: true, body: true },
        });
        const frustrated = detectFrustration(
          recentMsgs.reverse().map((m) => ({ senderId: m.senderId, body: m.body })),
          userId
        );

        return {
          id: c.id,
          partner,
          lastMessage: c.lastMessage,
          lastMessageAt: c.lastMessageAt ?? c.createdAt,
          unread,
          frustrated,
          mode: c.mode,
          // Untuk banner "admin kini online" di sisi customer/reseller
          adminOnline: partner.role === 'ADMIN' && getOnlineAdminIds().includes(partner.id),
          // Status online untuk titik hijau di daftar percakapan
          partnerOnline: getOnlineUserIds().includes(partner.id),
        };
      })
    );
    return result;
  },

  /** Total pesan belum dibaca (untuk badge) */
  async unreadCount(userId: string) {
    const count = await prisma.chatMessage.count({
      where: {
        readAt: null,
        senderId: { not: userId },
        conversation: { OR: [{ userAId: userId }, { userBId: userId }] },
      },
    });
    return { unread: count };
  },

  /** Pesan dalam percakapan; pesan masuk otomatis ditandai dibaca */
  async getMessages(convId: string, userId: string) {
    await conversationWithPartner(convId, userId);

    const messages = await prisma.chatMessage.findMany({
      where: { conversationId: convId },
      orderBy: { createdAt: 'asc' },
      take: 200,
      select: {
        id: true,
        senderId: true,
        body: true,
        isFromAi: true,
        createdAt: true,
      },
    });

    await prisma.chatMessage.updateMany({
      where: { conversationId: convId, senderId: { not: userId }, readAt: null },
      data: { readAt: new Date() },
    });

    return messages;
  },

  /** Kirim pesan */
  async sendMessage(convId: string, senderId: string, body: string) {
    await conversationWithPartner(convId, senderId);

    const [message] = await prisma.$transaction([
      prisma.chatMessage.create({
        data: { conversationId: convId, senderId, body },
        select: { id: true, senderId: true, body: true, isFromAi: true, createdAt: true },
      }),
      prisma.chatConversation.update({
        where: { id: convId },
        data: {
          lastMessage: body.slice(0, 120),
          lastMessageAt: new Date(),
        },
      }),
    ]);

    // Deteksi frustrasi: jika PENGIRIM bukan admin dan pesannya frustratif → WA alert ke admin
    const convMeta = await prisma.chatConversation.findUnique({
      where: { id: convId },
      select: {
        userAId: true,
        userBId: true,
        mode: true,
        userA: { select: { role: true } },
        userB: { select: { role: true } },
      },
    });
    let frustrated = false;
    if (convMeta) {
      // Takeover: admin membalas saat percakapan ditangani AI → mode kembali ADMIN
      const senderRole = senderId === convMeta.userAId ? convMeta.userA.role : convMeta.userB.role;
      if (senderRole === 'ADMIN' && convMeta.mode === 'AI') {
        await setConversationMode(convId, 'ADMIN');
      }

      const isFrustrated = detectFrustration([{ senderId, body }], senderId);
      if (isFrustrated) {
        frustrated = true;
        const adminWithPhone = await prisma.user.findFirst({
          where: { role: 'ADMIN', isActive: true, phone: { not: null } },
          select: { phone: true },
        });
        if (adminWithPhone?.phone) {
          const sender = await prisma.user.findUnique({
            where: { id: senderId },
            select: { username: true, fullName: true },
          });
          wahaService
            .sendToPhone(
              adminWithPhone.phone,
              `⚠️ Pelanggan frustrasi di live chat
${sender?.fullName || sender?.username || 'User'} menulis pesan dengan nada negatif. Segera ambil alih percakapan di menu Chat.`
            )
            .catch(() => {});
        }
      }
    }

    // Emit real-time ke kedua peserta via WebSocket
    emitToConversation(convMeta!.userAId, convMeta!.userBId, 'chat:message', {
      conversationId: convId,
      message: { id: message.id, senderId: message.senderId, body: message.body, isFromAi: message.isFromAi, createdAt: message.createdAt },
      senderId,
      frustrated,
    });

    // Pesan sudah terkirim → indikator "sedang mengetik" pengirim pasti padam
    // di sisi lawan bicara, terlepas dari apakah klien sempat mengirim stop.
    emitTypingToPartner(convId, senderId, false, convMeta!.userAId, convMeta!.userBId);

    // AI auto-reply (hanya jika melibatkan admin & sesuai aturan mode/online) — fire-and-forget
    void maybeAiAutoReply(convId, senderId);

    return message;
  },

  /** Ubah mode percakapan: ADMIN (ditangani admin) atau AI (ditangani asisten) */
  async setMode(convId: string, userId: string, mode: 'ADMIN' | 'AI') {
    await conversationWithPartner(convId, userId);
    await setConversationMode(convId, mode);
    return { mode };
  },
};
