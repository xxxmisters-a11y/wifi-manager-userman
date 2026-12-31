import { prisma } from '../config/database';
import { AppError } from '../utils/AppError';

export interface InfoInput {
  title: string;
  body: string;
  audience: 'ALL' | 'CUSTOMER' | 'RESELLER';
  isActive?: boolean;
}

export const infoService = {
  /** Info aktif untuk dashboard user sesuai role (ALL atau role yang cocok) */
  async listForRole(role: string, take = 10) {
    const audiences: Array<'ALL' | 'CUSTOMER' | 'RESELLER'> =
      role === 'RESELLER' ? ['ALL', 'RESELLER'] : ['ALL', 'CUSTOMER'];

    return prisma.info.findMany({
      where: { isActive: true, audience: { in: audiences } },
      orderBy: { createdAt: 'desc' },
      take,
      select: {
        id: true,
        title: true,
        body: true,
        audience: true,
        createdAt: true,
      },
    });
  },

  async listAll() {
    return prisma.info.findMany({
      orderBy: { createdAt: 'desc' },
      include: { createdBy: { select: { username: true } } },
    });
  },

  async create(input: InfoInput, createdById: string) {
    return prisma.info.create({ data: { ...input, createdById } });
  },

  async update(id: string, input: Partial<InfoInput>) {
    const existing = await prisma.info.findUnique({ where: { id } });
    if (!existing) throw new AppError('Info tidak ditemukan', 404);
    return prisma.info.update({ where: { id }, data: input });
  },

  async remove(id: string) {
    const existing = await prisma.info.findUnique({ where: { id } });
    if (!existing) throw new AppError('Info tidak ditemukan', 404);
    await prisma.info.delete({ where: { id } });
  },
};
