import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';

const prisma = new PrismaClient();

async function main() {
  const username = process.env.SEED_ADMIN_USERNAME ?? 'admin';
  const email = process.env.SEED_ADMIN_EMAIL ?? 'admin@local.test';
  const password = process.env.SEED_ADMIN_PASSWORD ?? 'Admin12345!';

  const existing = await prisma.user.findFirst({
    where: { OR: [{ username }, { email }] },
  });
  if (existing) {
    console.log('Admin sudah ada, skip.');
    return;
  }

  await prisma.user.create({
    data: {
      username,
      email,
      passwordHash: await argon2.hash(password),
      role: 'ADMIN',
      fullName: 'Administrator',
    },
  });
  console.log(`✅ Admin dibuat: ${username} / ${password}`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());