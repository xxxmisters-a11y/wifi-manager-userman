import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const PROFILES = [
  {
    name: 'PPPoE 10 Mbps',
    um: 'PPP10M', // Pastikan profil ini ada di CHR, atau ganti dengan nama yang sesuai
    price: 150000,
    rateLimit: '10M/10M',
    validityDays: 30,
  },
];

async function main() {
  for (const p of PROFILES) {
    const existing = await prisma.pppoeProfile.findUnique({
      where: { umProfileName: p.um },
    });
    if (existing) {
      console.log(`⏩ Skip ${p.um} (sudah ada)`);
      continue;
    }
    await prisma.pppoeProfile.create({
      data: {
        name: p.name,
        umProfileName: p.um,
        price: p.price,
        rateLimit: p.rateLimit,
        validityDays: p.validityDays,
      },
    });
    console.log(`✅ ${p.um} (Rp${p.price})`);
  }
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());