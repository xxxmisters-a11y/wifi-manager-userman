import { Request } from 'express';
import { prisma } from '../config/database';
import { logger } from '../utils/logger';

export interface AuditInput {
  action: string;
  entity?: string;
  entityId?: string;
  meta?: Record<string, unknown>;
  /** Pelaku eksplisit — dipakai saat req.user belum ada (mis. proses login) */
  actor?: { id: string; username?: string; role?: string };
}

/**
 * Catat aksi penting ke AuditLog. Tidak pernah melempar error — audit
 * tidak boleh menggagalkan operasi utama.
 */
export async function audit(req: Request | null, input: AuditInput): Promise<void> {
  try {
    const actorId = input.actor?.id ?? req?.user?.id ?? null;
    let actorUsername = input.actor?.username ?? (req?.user as any)?.username ?? null;
    const actorRole = input.actor?.role ?? req?.user?.role ?? null;

    // Token JWT hanya membawa id & role — lengkapi username agar log terbaca
    if (!actorUsername && actorId) {
      const u = await prisma.user.findUnique({
        where: { id: actorId },
        select: { username: true },
      });
      actorUsername = u?.username ?? null;
    }

    await prisma.auditLog.create({
      data: {
        userId: actorId,
        username: actorUsername,
        role: actorRole,
        action: input.action,
        entity: input.entity ?? null,
        entityId: input.entityId ?? null,
        meta: input.meta ? (input.meta as any) : undefined,
        ip: req?.ip ?? null,
        userAgent: req?.headers?.['user-agent'] ?? null,
      },
    });
  } catch (err) {
    logger.warn({ err, action: input.action }, 'Gagal menulis audit log');
  }
}

export const auditService = {
  async list(opts: { page?: number; pageSize?: number; action?: string; entity?: string; userId?: string }) {
    const page = Math.max(1, opts.page ?? 1);
    const pageSize = Math.min(100, opts.pageSize ?? 50);
    const where: any = {};
    if (opts.action) where.action = { contains: opts.action };
    if (opts.entity) where.entity = opts.entity;
    if (opts.userId) where.userId = opts.userId;

    const [items, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.auditLog.count({ where }),
    ]);

    return { items, total, page, pageSize };
  },

  /** Daftar action unik untuk filter di UI */
  async actions() {
    const rows = await prisma.auditLog.findMany({
      select: { action: true, entity: true },
      distinct: ['action'],
      orderBy: { action: 'asc' },
      take: 200,
    });
    return rows;
  },
};
