import { prisma } from '../config/database';
import { aiChat } from './ai.service';
import { settingsService } from './settings.service';
import { emitToConversation, emitToUser, getOnlineAdminIds, setOnAdminOnline, emitReplyStatus } from '../config/socket';
import { logger } from '../utils/logger';

/**
 * AI auto-reply untuk live chat saat admin tidak online.
 *
 * Aturan:
 * - Hanya percakapan yang melibatkan ADMIN (customer↔admin, reseller↔admin).
 * - Pengirim bukan admin + tidak ada admin online → AI membalas, mode percakapan
 *   ditandai 'AI'.
 * - Admin online + mode 'ADMIN' → perilaku normal (tanpa AI).
 * - Admin online + mode 'AI' (customer memilih "lanjut dengan AI") → AI tetap membalas.
 * - Admin mengirim pesan saat mode 'AI' → otomatis takeover (mode kembali 'ADMIN').
 */

const FALLBACK_REPLY =
  '🤖 Admin sedang tidak online. Pesan Anda sudah kami terima dan akan dibalas admin secepatnya. Terima kasih! 🙏';

async function buildSystemPrompt(adminOnline: boolean): Promise<string> {
  const [appName, aboutContent] = await Promise.all([
    settingsService.getString('appName'),
    settingsService.getString('aboutContent'),
  ]);
  const profiles = await prisma.voucherProfile.findMany({
    where: { isActive: true },
    select: { name: true, priceCustomer: true, validity: true, timeLimit: true, dataLimit: true },
    orderBy: { priceCustomer: 'asc' },
  });
  const catalogText = profiles
    .map(
      (p) =>
        `- ${p.name}: Rp${Number(p.priceCustomer).toLocaleString('id-ID')}, aktif ${p.validity}${p.timeLimit ? `, batas ${p.timeLimit}` : ''}${p.dataLimit ? `, kuota ${p.dataLimit}` : ''}`
    )
    .join('\n');

  return `Kamu adalah asisten layanan pelanggan ${appName} — penyedia voucher hotspot & PPPoE.
Saat ini ADMIN SEDANG TIDAK ONLINE, jadi kamu yang membalas percakapan ini${adminOnline ? ' (admin memilih biarkan kamu melanjutkan)' : ''}.
Bahasa Indonesia, ramah, singkat (maksimal 3 paragraf pendek), emoji secukupnya.

Daftar paket voucher:
${catalogText}

Info perusahaan:
${(aboutContent || '').slice(0, 500)}

Aturan:
- Harga & paket hanya dari daftar di atas — jangan mengarang.
- Jika user menanyakan status/sisa waktu voucher dan menyebut kode (4-16 karakter alfanumerik), jawab HANYA JSON: {"action":"check_voucher","code":"KODENYA"}
- Untuk keluhan teknis berat, katakan pesannya akan diteruskan ke admin saat kembali online.
- Jangan mengaku manusia; kamu asisten otomatis.`;
}

/** Cek status voucher untuk aksi JSON dari AI (pola sama dengan portal chatbot) */
async function checkVoucherText(codeRaw: string): Promise<string> {
  const code = codeRaw.trim().toUpperCase();
  const voucher = await prisma.voucherCode.findUnique({
    where: { code },
    include: { profile: { select: { name: true, validity: true } } },
  });
  if (!voucher) return `Kode ${code} tidak ditemukan di sistem.`;
  const statusMap: Record<string, string> = {
    AVAILABLE: 'belum terjual',
    SOLD: 'belum dipakai — siap digunakan login hotspot',
    USED: 'sudah pernah dipakai',
    EXPIRED: 'kedaluwarsa',
  };
  return `${statusMap[voucher.status] ?? voucher.status} — paket ${voucher.profile.name}, masa aktif ${voucher.profile.validity}`;
}

/** Simpan & siarkan pesan balasan AI (senderId = pihak admin di percakapan) */
async function sendAiMessage(
  convId: string,
  adminPartyId: string,
  otherPartyId: string,
  body: string
) {
  const [message] = await prisma.$transaction([
    prisma.chatMessage.create({
      data: { conversationId: convId, senderId: adminPartyId, body, isFromAi: true },
      select: { id: true, senderId: true, body: true, createdAt: true, isFromAi: true },
    }),
    prisma.chatConversation.update({
      where: { id: convId },
      data: { lastMessage: body.slice(0, 120), lastMessageAt: new Date() },
    }),
  ]);

  emitToUser(adminPartyId, 'chat:message', { conversationId: convId, message });
  emitToUser(otherPartyId, 'chat:message', { conversationId: convId, message });
  return message;
}

/** Tandai mode percakapan & siarkan ke kedua peserta */
export async function setConversationMode(convId: string, mode: 'ADMIN' | 'AI') {
  await prisma.chatConversation.update({ where: { id: convId }, data: { mode } });
  const conv = await prisma.chatConversation.findUnique({
    where: { id: convId },
    select: { userAId: true, userBId: true },
  });
  if (conv) {
    emitToConversation(conv.userAId, conv.userBId, 'chat:mode_changed', {
      conversationId: convId,
      mode,
    });
  }
}

/**
 * Dipanggil setelah pesan USER (non-admin) terkirim.
 * Menentukan apakah AI perlu membalas, lalu membalas (fire-and-forget, fail-safe).
 */
export async function maybeAiAutoReply(convId: string, senderId: string): Promise<void> {
  let typingConv: { convId: string; userAId: string; userBId: string } | null = null;
  try {
    const cfg = await settingsService.getAll();
    if (cfg.aiEnabled !== true) return;

    const conv = await prisma.chatConversation.findUnique({
      where: { id: convId },
      include: {
        userA: { select: { id: true, role: true } },
        userB: { select: { id: true, role: true } },
      },
    });
    if (!conv) return;

    const adminParty = conv.userA.role === 'ADMIN' ? conv.userA : conv.userB.role === 'ADMIN' ? conv.userB : null;
    if (!adminParty) return; // bukan percakapan dengan admin (mis. customer↔reseller)
    if (senderId === adminParty.id) return; // pesan admin — tidak perlu AI

    const otherPartyId = adminParty.id === conv.userAId ? conv.userBId : conv.userAId;
    const adminOnline = getOnlineAdminIds().length > 0;
    const mode = conv.mode;

    if (adminOnline && mode !== 'AI') return; // admin online & percakapan normal

    // Admin offline → percakapan ditangani AI; tandai mode-nya
    if (!adminOnline && mode !== 'AI') {
      await setConversationMode(convId, 'AI');
    }

    // AI pasti akan membalas → tampilkan indikator mengetik ke kedua peserta
    typingConv = { convId, userAId: conv.userAId, userBId: conv.userBId };
    emitReplyStatus(convId, 'AI', true, conv.userAId, conv.userBId);

    // Jeda kecil agar terasa natural, lalu generate balasan
    await new Promise((r) => setTimeout(r, 1200));

    const history = await prisma.chatMessage.findMany({
      where: { conversationId: convId },
      orderBy: { createdAt: 'desc' },
      take: 12,
      select: { senderId: true, body: true, isFromAi: true },
    });
    history.reverse();

    const msgs: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
      { role: 'system', content: await buildSystemPrompt(adminOnline) },
      ...history.map((m) => ({
        role: (m.senderId === adminParty.id ? 'assistant' : 'user') as 'user' | 'assistant',
        content: m.body,
      })),
    ];

    let reply = await aiChat(msgs, 500);

    // Maksimal 1 pemanggilan tool (cek voucher)
    const actionMatch = reply.match(/\{[\s\S]*\}/);
    if (actionMatch) {
      try {
        const parsed = JSON.parse(actionMatch[0]);
        if (parsed.action === 'check_voucher' && typeof parsed.code === 'string') {
          const statusText = await checkVoucherText(parsed.code);
          msgs.push({ role: 'assistant', content: reply });
          msgs.push({
            role: 'user',
            content: `[HASIL CEK] ${statusText}\n\nSampaikan hasil ini ke user dengan ramah.`,
          });
          reply = await aiChat(msgs, 400);
        }
      } catch {
        // bukan JSON aksi — biarkan jawaban biasa
      }
    }

    if (reply) {
      await sendAiMessage(convId, adminParty.id, otherPartyId, reply.slice(0, 2000));
      logger.info({ convId }, '[chat-ai] balasan AI terkirim');
    }
  } catch (err) {
    // AI gagal (provider down/kuota habis) → fallback statis agar pelanggan tidak menggantung
    logger.warn({ err }, '[chat-ai] auto-reply gagal, kirim fallback');
    try {
      const conv = await prisma.chatConversation.findUnique({
        where: { id: convId },
        include: {
          userA: { select: { id: true, role: true } },
          userB: { select: { id: true, role: true } },
        },
      });
      if (!conv) return;
      const adminParty = conv.userA.role === 'ADMIN' ? conv.userA : conv.userB.role === 'ADMIN' ? conv.userB : null;
      if (!adminParty || senderId === adminParty.id) return;
      const otherPartyId = adminParty.id === conv.userAId ? conv.userBId : conv.userAId;
      await sendAiMessage(convId, adminParty.id, otherPartyId, FALLBACK_REPLY);
    } catch {
      // kegagalan total — abaikan
    }
  } finally {
    // Indikator AI harus selalu padam, apa pun hasilnya
    if (typingConv) {
      emitReplyStatus(typingConv.convId, 'AI', false, typingConv.userAId, typingConv.userBId);
    }
  }
}

/**
 * Dipanggil saat ADMIN konek via WebSocket.
 * Beri tahu semua user online yang percakapannya sedang ditangani AI,
 * agar frontend menampilkan pilihan "bicara dengan admin / lanjut dengan AI".
 */
export async function notifyCustomersOfAdminOnline(): Promise<void> {
  try {
    const convs = await prisma.chatConversation.findMany({
      where: { mode: 'AI' },
      include: {
        userA: { select: { id: true, role: true } },
        userB: { select: { id: true, role: true } },
      },
    });
    const online = new Set(getOnlineAdminIds());
    for (const c of convs) {
      const adminParty = c.userA.role === 'ADMIN' ? c.userA : c.userB.role === 'ADMIN' ? c.userB : null;
      if (!adminParty || !online.has(adminParty.id)) continue;
      const otherPartyId = adminParty.id === c.userAId ? c.userBId : c.userAId;
      if (otherPartyId === adminParty.id) continue;
      emitToUser(otherPartyId, 'chat:admin_online', { conversationId: c.id });
    }
  } catch (err) {
    logger.warn({ err }, '[chat-ai] notify admin online gagal');
  }
}

// Pasang hook: saat admin konek via WebSocket, beri tahu pelanggan dgn chat mode AI
setOnAdminOnline(notifyCustomersOfAdminOnline);
