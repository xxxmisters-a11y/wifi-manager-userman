import { Request, Response } from 'express';
import { z } from 'zod';
import { voucherService } from '../services/voucher.service';
import { audit } from '../services/audit.service';

const profileSchema = z.object({
  name: z.string().min(1).max(80),
  umProfileName: z.string().min(1).max(80),
  priceCustomer: z.number().int().min(0),
  priceReseller: z.number().int().min(0),
  validity: z.string().min(1).max(20),
  timeLimit: z.string().max(20).optional(),
  dataLimit: z.string().max(20).optional(),
});

const batchSchema = z.object({
  profileId: z.string().min(1),
  quantity: z.number().int().min(1).max(1000),
  batchLabel: z.string().max(80).optional(),
  isOffline: z.boolean().optional(),
});

export const voucherController = {
  // ===== Profil =====
  async listProfiles(req: Request, res: Response) {
    const activeOnly = req.query.all !== 'true';
    const profiles = await voucherService.listProfiles(activeOnly);
    res.json({ success: true, data: profiles });
  },

  async getProfile(req: Request, res: Response) {
    const profile = await voucherService.getProfile(req.params.id);
    res.json({ success: true, data: profile });
  },

  async createProfile(req: Request, res: Response) {
    const data = profileSchema.parse(req.body);
    const profile = await voucherService.createProfile(data);
    await audit(req, {
      action: 'voucher_profile.create',
      entity: 'voucher_profile',
      entityId: profile.id,
      meta: { name: profile.name, umProfileName: profile.umProfileName },
    });
    res.status(201).json({ success: true, data: profile });
  },

  async updateProfile(req: Request, res: Response) {
    const data = profileSchema.partial().extend({ isActive: z.boolean().optional() }).parse(req.body);
    const profile = await voucherService.updateProfile(req.params.id, data);
    await audit(req, {
      action: 'voucher_profile.update',
      entity: 'voucher_profile',
      entityId: req.params.id,
      meta: { changes: data },
    });
    res.json({ success: true, data: profile });
  },

  // ===== Batch =====
  async generateBatch(req: Request, res: Response) {
    const data = batchSchema.parse(req.body);
    const result = await voucherService.generateBatch(data, req.user!.id);
    await audit(req, {
      action: 'voucher.generate_batch',
      entity: 'voucher_batch',
      entityId: result.batchId,
      meta: {
        profileName: result.profileName,
        totalCreated: result.totalCreated,
        totalFailed: result.totalFailed,
        isOffline: data.isOffline ?? false,
      },
    });
    res.status(201).json({ success: true, data: result });
  },

  async listBatches(_req: Request, res: Response) {
    const batches = await voucherService.listBatches();
    res.json({ success: true, data: batches });
  },

  async search(req: Request, res: Response) {
    const vouchers = await voucherService.searchVouchers(String(req.query.q ?? ''));
    res.json({ success: true, data: vouchers });
  },

  /** R6: satu voucher berdasarkan kode — untuk cetak ulang satuan */
  async byCode(req: Request, res: Response) {
    const voucher = await voucherService.getByCode(String(req.params.code ?? ''));
    if (!voucher) {
      res.status(404).json({ success: false, message: 'Kode voucher tidak ditemukan' });
      return;
    }
    res.json({ success: true, data: voucher });
  },

  async listVouchers(req: Request, res: Response) {
    const batchId = req.params.batchId;
    const status = req.query.status as string | undefined;
    const vouchers = await voucherService.listVouchersByBatch(batchId, status);
    res.json({ success: true, data: vouchers });
  },

  async deleteVoucher(req: Request, res: Response) {
    await voucherService.deleteVoucher(req.params.id);
    await audit(req, { action: 'voucher.delete', entity: 'voucher', entityId: req.params.id });
    res.json({ success: true, message: 'Voucher dihapus' });
  },


  /** Sinkron manual: tandai voucher terjual yang sudah pernah dipakai */
  async syncUsage(_req: Request, res: Response) {
    const result = await voucherService.syncUsedStatus();
    res.json({ success: true, data: result, message: `Sinkron selesai: ${result.markedUsed} voucher ditandai USED` });
  },


  /** Tandai batch untuk penjualan fisik (tidak bisa dibeli online) */
  async markBatchOffline(req: Request, res: Response) {
    const data = await voucherService.markBatchOffline(req.params.batchId);
    await audit(req, {
      action: 'voucher.mark_offline',
      entity: 'voucher_batch',
      entityId: req.params.batchId,
      meta: { marked: data.marked },
    });
    res.json({ success: true, data, message: `${data.marked} voucher ditandai penjualan fisik` });
  },

  /** Voucher yang sedang dipakai online (sesi aktif di router) */
  async activeUsage(_req: Request, res: Response) {
    const data = await voucherService.getActiveUsage();
    res.json({ success: true, data });
  },


  /** R7: sesi hotspot aktif milik user sendiri */
  async myUsage(req: Request, res: Response) {
    const data = await voucherService.getMyUsage(req.user!.id);
    res.json({ success: true, data });
  },

  /** Voucher milik user yang sedang login */
  async myVouchers(req: Request, res: Response) {
    const data = await voucherService.listMine(req.user!.id);
    res.json({ success: true, data });
  },

  // ===== Katalog (Customer/Reseller) =====
  async catalog(req: Request, res: Response) {
    const profiles = await voucherService.listProfiles(true);
    const role = req.user!.role;

    // Hitung stok tersedia per profil
    const stocks = await Promise.all(
      profiles.map(async (p) => {
        const count = await prisma.voucherCode.count({
          where: { profileId: p.id, status: 'AVAILABLE', isOffline: false },
        });
        return {
          id: p.id,
          name: p.name,
          umProfileName: p.umProfileName,
          validity: p.validity,
          timeLimit: p.timeLimit,
          dataLimit: p.dataLimit,
          price: role === 'RESELLER' ? p.priceReseller.toString() : p.priceCustomer.toString(),
          priceCustomer: p.priceCustomer.toString(),
          priceReseller: p.priceReseller.toString(),
          stock: count,
        };
      })
    );

    res.json({ success: true, data: stocks });
  },
};

// import prisma di atas file
import { prisma } from '../config/database';