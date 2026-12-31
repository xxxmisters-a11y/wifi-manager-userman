import { prisma } from '../config/database';
import { AppError } from '../utils/AppError';

export const notificationService = {
  async list(userId: string, page = 1, pageSize = 20, unreadOnly = false) {
    const skip = (page - 1) * pageSize;
    const where = {
      userId,
      ...(unreadOnly ? { isRead: false } : {}),
    };
    const [items, total, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
      prisma.notification.count({ where }),
      prisma.notification.count({ where: { userId, isRead: false } }),
    ]);
    return { items, total, unreadCount, page, pageSize };
  },


  async unreadTotal(userId: string) {
    const count = await prisma.notification.count({
      where: { userId, isRead: false },
    });
    return { unread: count };
  },
  async markRead(userId: string, notificationId: string) {
    const notif = await prisma.notification.findUnique({
      where: { id: notificationId },
    });
    if (!notif) throw new AppError('Notifikasi tidak ditemukan', 404);
    if (notif.userId !== userId) throw new AppError('Akses ditolak', 403);

    return prisma.notification.update({
      where: { id: notificationId },
      data: { isRead: true, readAt: new Date() },
    });
  },

  async markAllRead(userId: string) {
    const result = await prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return { updated: result.count };
  },
};