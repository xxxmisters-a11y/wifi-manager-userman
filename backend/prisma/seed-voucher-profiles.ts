import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Data dari CHR Anda — harga reseller = 90% dari customer, dibulatkan ke bawah ke 100
const PROFILES = [
  { name: 'Voucher 30 Menit',  um: '30menit', priceCustomer: 0,     validity: '30m' },
  { name: 'Voucher 1 Jam',     um: '1jam',    priceCustomer: 1000,  validity: '1h'  },
  { name: 'Voucher 3 Jam',     um: '3jam',    priceCustomer: 2000,  validity: '3h'  },
  { name: 'Voucher 10 Jam',    um: '10jam',   priceCustomer: 4000,  validity: '10h' },
  { name: 'Voucher 1 Hari',    um: '1hari',   priceCustomer: 5000,  validity: '1d'  },
  { name: 'Voucher 7 Hari',    um: '7hari',   priceCustomer: 25000, validity: '1w'  },
  { name: 'Voucher 30 Hari',   um: '30hari',  priceCustomer: 55000, validity: '4w2d' },
  { name: 'Voucher Custom 3 Device', um: 'custom3', priceCustomer: 145000, validity: '4w2d' },
  { name: 'Voucher Custom 5 Device', um: 'custom5', priceCustomer: 195000, validity: '4w2d' },
];

function resellerPrice(customer: number): number {
  if (customer === 0) return 0;
  return Math.floor((customer * 0.9) / 100) * 100;
}

async function main() {
  for (const p of PROFILES) {
    const existing = await prisma.voucherProfile.findUnique({
      where: { umProfileName: p.um },
    });
    if (existing) {
      console.log(`⏩ Skip ${p.um} (sudah ada)`);
      continue;
    }
    await prisma.voucherProfile.create({
      data: {
        name: p.name,
        umProfileName: p.um,
        priceCustomer: p.priceCustomer,
        priceReseller: resellerPrice(p.priceCustomer),
        validity: p.validity,
        isActive: true,
      },
    });
    console.log(`✅ ${p.um} (customer: ${p.priceCustomer}, reseller: ${resellerPrice(p.priceCustomer)})`);
  }
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());