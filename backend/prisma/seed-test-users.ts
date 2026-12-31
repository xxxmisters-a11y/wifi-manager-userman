import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';

const prisma = new PrismaClient();

const TEST_USERS = [
  {
    username: 'customer',
    email: 'customer@test.local',
    password: process.env.SEED_CUSTOMER_PASSWORD ?? 'Customer123!',
    fullName: 'Customer Uji',
    role: 'CUSTOMER' as const,
    balance: 0,
  },
  {
    username: 'reseller',
    email: 'reseller@test.local',
    password: process.env.SEED_RESELLER_PASSWORD ?? 'Reseller123!',
    fullName: 'Reseller Uji',
    role: 'RESELLER' as const,
    // Saldo awal agar pembayaran metode SALDO bisa diuji
    balance: 100_000,
  },
];

async function main() {
  for (const u of TEST_USERS) {
    const existing = await prisma.user.findFirst({
      where: { OR: [{ username: u.username }, { email: u.email }] },
    });
    if (existing) {
      console.log(`User ${u.username} sudah ada, skip.`);
      continue;
    }

    await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          username: u.username,
          email: u.email,
          passwordHash: await argon2.hash(u.password),
          fullName: u.fullName,
          role: u.role,
          balance: u.balance,
        },
      });

      if (u.balance > 0) {
        await tx.balanceMutation.create({
          data: {
            userId: user.id,
            amount: u.balance,
            balanceBefore: 0,
            balanceAfter: u.balance,
            type: 'TOPUP_CASH',
            referenceId: 'SEED-TEST',
            description: 'Saldo awal akun uji',
          },
        });
      }
    });

    console.log(`✅ ${u.role} dibuat: ${u.username} / ${u.password} (saldo: ${u.balance})`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
