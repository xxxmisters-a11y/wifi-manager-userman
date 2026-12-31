import { prisma } from '../config/database';

/**
 * Generate kode unik 3 digit (1-999) sehingga finalAmount (base + kode) TIDAK
 * bentrok dengan transaksi aktif mana pun — lintas nominal, bukan hanya nominal
 * yang sama. Tanpa ini, misal voucher 9.500+515 dan topup 10.000+15 sama-sama
 * menjadi 10.015, dan satu pembayaran bisa melunasi dua transaksi sekaligus.
 * Transaksi EXPIRED <15 menit juga dihitung karena pembayarannya masih bisa
 * datang dan dicocokkan oleh job rekonsiliasi.
 */
export async function generateUniqueCode(baseAmount: number): Promise<number> {
  const since = new Date(Date.now() - 15 * 60 * 1000);

  const active = await prisma.transaction.findMany({
    where: {
      status: { in: ['PENDING', 'PAID', 'EXPIRED'] },
      createdAt: { gte: since },
    },
    select: { finalAmount: true },
  });

  const usedFinalAmounts = new Set(active.map((r) => Number(r.finalAmount)));

  // Coba acak sampai dapat nominal yang belum dipakai transaksi lain
  for (let i = 0; i < 200; i++) {
    const candidate = Math.floor(Math.random() * 999) + 1;
    if (!usedFinalAmounts.has(baseAmount + candidate)) return candidate;
  }

  // Fallback: cari linear
  for (let i = 1; i <= 999; i++) {
    if (!usedFinalAmounts.has(baseAmount + i)) return i;
  }

  throw new Error('Semua nominal + kode unik sedang terpakai');
}
