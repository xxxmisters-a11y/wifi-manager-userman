import { Request, Response } from 'express';
import { z } from 'zod';
import ExcelJS from 'exceljs';
import { statsService } from '../services/stats.service';

const querySchema = z.object({
  days: z.coerce.number().int().min(1).max(365).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  type: z.enum(['VOUCHER', 'TOPUP', 'PPPOE_NEW', 'PPPOE_RENEWAL']).optional(),
  format: z.enum(['json', 'csv', 'xlsx']).optional(),
});

function csvEscape(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const adminReportsController = {
  /** Deret pendapatan per hari (untuk grafik) */
  async revenue(req: Request, res: Response) {
    const { days } = querySchema.parse(req.query);
    const data = await statsService.getRevenueSeries(days ?? 30);
    res.json({ success: true, data });
  },

  /** Daftar transaksi + ringkasan; format=csv mengunduh file */
  async transactions(req: Request, res: Response) {
    const q = querySchema.parse(req.query);
    const { items, summary } = await statsService.getReportTransactions({
      from: q.from ? new Date(q.from) : undefined,
      to: q.to ? new Date(q.to) : undefined,
      type: q.type,
    });

    if (q.format === 'xlsx') {
      const wb = new ExcelJS.Workbook();
      wb.creator = 'WiFi Manager';

      // ===== Lembar Transaksi =====
      const ws = wb.addWorksheet('Transaksi', {
        views: [{ state: 'frozen', ySplit: 3 }],
      });

      // Judul + periode
      ws.mergeCells('A1:K1');
      const periode = q.from || q.to ? `${q.from ? new Date(q.from).toLocaleDateString('id-ID') : 'awal'} – ${q.to ? new Date(q.to).toLocaleDateString('id-ID') : 'sekarang'}` : 'Semua Periode';
      ws.getCell('A1').value = `Laporan Transaksi (${periode})`;
      ws.getCell('A1').font = { bold: true, size: 14, color: { argb: 'FF1E293B' } };
      ws.mergeCells('A2:K2');
      ws.getCell('A2').value = `Dibuat: ${new Date().toLocaleString('id-ID')} · ${items.length} transaksi`;
      ws.getCell('A2').font = { size: 10, color: { argb: 'FF64748B' } };

      const header = [
        'Tanggal', 'Reference', 'Username', 'Nama', 'Role', 'Tipe',
        'Metode', 'Nominal', 'Status', 'Voucher', 'Akun PPPoE',
      ];
      const headRow = ws.addRow(header);
      headRow.eachCell((c) => {
        c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
        c.alignment = { vertical: 'middle', horizontal: 'center' };
      });

      for (const t of items) {
        const row = ws.addRow([
          t.createdAt.toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' }),
          t.referenceId,
          t.user?.username ?? '',
          t.user?.fullName ?? '',
          t.user?.role ?? '',
          t.type,
          t.paymentMethod,
          Number(t.finalAmount),
          t.status,
          t.voucherCode?.code ?? '',
          t.pppoeSub?.username ?? '',
        ]);
        row.getCell(8).numFmt = '"Rp"#,##0';
      }

      const total = items.reduce((s, t) => s + Number(t.finalAmount), 0);
      const totalRow = ws.addRow(['TOTAL', '', '', '', '', '', '', total, `${items.length} transaksi`, '', '']);
      totalRow.getCell(1).font = { bold: true };
      totalRow.getCell(8).numFmt = '"Rp"#,##0';
      totalRow.getCell(8).font = { bold: true };
      totalRow.getCell(9).font = { bold: true };
      totalRow.eachCell((c) => {
        c.border = { top: { style: 'medium' } };
      });

      // Lebar kolom otomatis dari panjang konten
      ws.columns.forEach((col, i) => {
        let max = header[i]?.length ?? 10;
        col.eachCell?.({ includeEmpty: false }, (cell) => {
          max = Math.max(max, String(cell.value ?? '').length);
        });
        col.width = Math.min(34, Math.max(10, max + 2));
      });

      // ===== Lembar Ringkasan =====
      const ws2 = wb.addWorksheet('Ringkasan');
      ws2.mergeCells('A1:D1');
      ws2.getCell('A1').value = 'Ringkasan per Tipe & Metode Pembayaran';
      ws2.getCell('A1').font = { bold: true, size: 12 };
      const head2 = ws2.addRow(['Tipe', 'Metode', 'Jumlah Transaksi', 'Total Nominal']);
      head2.eachCell((c) => {
        c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
      });
      for (const s of summary) {
        const r = ws2.addRow([s.type, s.paymentMethod, s._count, Number(s._sum.finalAmount ?? 0)]);
        r.getCell(4).numFmt = '"Rp"#,##0';
      }
      ws2.columns.forEach((col, i) => {
        let max = head2.getCell(i + 1).value?.toString().length ?? 12;
        col.eachCell?.({ includeEmpty: false }, (cell) => {
          max = Math.max(max, String(cell.value ?? '').length);
        });
        col.width = Math.min(34, Math.max(12, max + 2));
      });

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="laporan-transaksi-${new Date().toISOString().slice(0, 10)}.xlsx"`);
      await wb.xlsx.write(res);
      return;
    }

    if (q.format === 'csv') {
      const header = [
        'Tanggal', 'Reference', 'Username', 'Nama', 'Role', 'Tipe',
        'Metode', 'Nominal', 'Status', 'Voucher', 'Akun PPPoE',
      ];
      const lines = [header.join(',')];
      for (const t of items) {
        lines.push(
          [
            t.createdAt.toISOString(),
            t.referenceId,
            t.user?.username,
            t.user?.fullName,
            t.user?.role,
            t.type,
            t.paymentMethod,
            t.finalAmount,
            t.status,
            t.voucherCode?.code,
            t.pppoeSub?.username,
          ]
            .map(csvEscape)
            .join(',')
        );
      }
      const total = items.reduce((s, t) => s + Number(t.finalAmount), 0);
      lines.push('');
      lines.push(['TOTAL', '', '', '', '', '', '', total, `${items.length} transaksi`, '', ''].map(csvEscape).join(','));

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="laporan-transaksi-${Date.now()}.csv"`);
      res.send('\uFEFF' + lines.join('\n')); // BOM agar Excel membaca UTF-8
      return;
    }

    res.json({ success: true, data: { items, summary, total: items.length } });
  },
};
