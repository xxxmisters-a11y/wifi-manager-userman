import { Request, Response } from 'express';
import { z } from 'zod';
import { audit } from '../services/audit.service';
import { invoiceService } from '../services/invoice.service';

const cashPaySchema = z.object({
  note: z.string().max(200).optional(),
});

export const invoiceController = {
  async mine(req: Request, res: Response) {
    const data = await invoiceService.listMine(req.user!.id);
    res.json({ success: true, data });
  },

  async payQris(req: Request, res: Response) {
    const data = await invoiceService.payWithQris(req.user!.id, req.params.id);
    res.status(201).json({ success: true, data });
  },

  async payCash(req: Request, res: Response) {
    const { note } = cashPaySchema.parse(req.body ?? {});
    const data = await invoiceService.payWithCash(req.user!.id, req.params.id, note);
    res.status(201).json({ success: true, data });
  },

  async adminList(req: Request, res: Response) {
    const data = await invoiceService.listAll(req.query.status as string | undefined);
    res.json({ success: true, data });
  },

  /** R3: ringkasan tagihan lewat tempo (dialog konfirmasi) */
  async overdueSummary(req: Request, res: Response) {
    const data = await invoiceService.overdueSummary();
    res.json({ success: true, data });
  },

  /** R3: kirim WA pengingat massal ke pelanggan dengan tagihan lewat tempo */
  async remindOverdue(req: Request, res: Response) {
    const result = await invoiceService.remindOverdueNow();
    await audit(req, { action: 'wa.invoice_reminder', entity: 'invoice', meta: result });
    res.json({ success: true, data: result, message: `${result.sent} pengingat terkirim${result.failed ? `, ${result.failed} gagal (tanpa nomor HP)` : ''}` });
  },
};
