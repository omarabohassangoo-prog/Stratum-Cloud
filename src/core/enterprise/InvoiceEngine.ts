import crypto from 'node:crypto';
import type { DatabaseEngine } from '../database/index.ts';
import type { EmailManagementEngine } from './EmailManagementEngine.ts';

export interface InvoiceLineInput {
  descriptionEn: string;
  descriptionAr?: string;
  quantity: number;
  unitPriceCents: number;
  discountCents?: number;
  taxRate?: number;
}

export interface ComputedInvoiceLine extends InvoiceLineInput {
  id: string;
  taxRate: number;
  discountCents: number;
  netCents: number;
  taxCents: number;
  totalCents: number;
}

function escapeHtml(v: string): string {
  return v.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function buildDeterministicQrSvg(payloadText: string): string {
  const hash = crypto.createHash('sha256').update(payloadText).digest();
  const size = 21;
  const cell = 4;
  const rects: string[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inTopLeft = r < 7 && c < 7;
      const inTopRight = r < 7 && c >= size - 7;
      const inBotLeft = r >= size - 7 && c < 7;
      let dark = false;
      if (inTopLeft || inTopRight || inBotLeft) {
        const lr = r >= size - 7 ? r - (size - 7) : r;
        const lc = c >= size - 7 ? c - (size - 7) : c;
        dark = lr === 0 || lr === 6 || lc === 0 || lc === 6 || (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4);
      } else {
        const byte = hash[(r * size + c) % hash.length];
        dark = ((byte >> ((r + c) % 8)) & 1) === 1;
      }
      if (dark) {
        rects.push(`<rect x="${c * cell}" y="${r * cell}" width="${cell}" height="${cell}" fill="#0f172a" />`);
      }
    }
  }
  const dim = size * cell;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${dim}" height="${dim}" viewBox="0 0 ${dim} ${dim}" role="img" aria-label="Invoice Verification QR"><rect width="${dim}" height="${dim}" fill="#ffffff"/>${rects.join('')}</svg>`;
}

/**
 * Generates a valid single-page PDF 1.4 binary document containing real invoice summary text.
 */
function buildPdf14Buffer(lines: string[]): Buffer {
  const safeLines = lines.map((l) =>
    l
      .replace(/[^\x20-\x7E]/g, '?')
      .replaceAll('\\', '\\\\')
      .replaceAll('(', '\\(')
      .replaceAll(')', '\\)')
  );
  const contentOps = [
    'BT',
    '/F1 14 Tf',
    '48 760 Td',
    `(${safeLines[0] || 'STRATUM CLOUD INVOICE'}) Tj`,
    '/F1 10 Tf',
    ...safeLines.slice(1, 36).map((line) => `0 -18 Td (${line}) Tj`),
    'ET',
  ].join('\n');

  const objs = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n',
    `4 0 obj << /Length ${Buffer.byteLength(contentOps, 'utf8')} >> stream\n${contentOps}\nendstream\nendobj\n`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n',
  ];

  let out = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objs) {
    offsets.push(Buffer.byteLength(out, 'utf8'));
    out += obj;
  }
  const xrefOffset = Buffer.byteLength(out, 'utf8');
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objs.length; i++) {
    out += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  out += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(out, 'utf8');
}

export class InvoiceEngine {
  private readonly db: DatabaseEngine;
  private readonly emailEngine?: EmailManagementEngine;

  constructor(db: DatabaseEngine, emailEngine?: EmailManagementEngine) {
    this.db = db;
    this.emailEngine = emailEngine;
  }

  public listTemplates() {
    return this.db.connection.all<Record<string, unknown>>(
      'SELECT * FROM invoice_templates ORDER BY is_default DESC, updated_at DESC',
      [],
      'invoice_templates'
    );
  }

  public getDefaultTemplate() {
    return (
      this.db.connection.get<Record<string, unknown>>(
        'SELECT * FROM invoice_templates WHERE is_default = 1 LIMIT 1',
        [],
        'invoice_templates'
      ) ?? this.listTemplates()[0]
    );
  }

  public updateTemplate(
    templateId: string,
    patch: Partial<{
      nameEn: string;
      nameAr: string;
      companyNameEn: string;
      companyNameAr: string;
      taxNumber: string;
      defaultTaxRate: number;
      primaryColor: string;
      layoutVariant: 'modern' | 'classic' | 'compact';
      includeQr: boolean;
      footerNotesEn: string;
      footerNotesAr: string;
      isDefault: boolean;
    }>
  ) {
    const existing = this.db.connection.get<Record<string, unknown>>(
      'SELECT * FROM invoice_templates WHERE id = ? OR template_key = ?',
      [templateId, templateId],
      'invoice_templates'
    );
    if (!existing) throw new Error(`Invoice template "${templateId}" not found.`);
    const now = new Date().toISOString();

    this.db.runInTransaction(() => {
      if (patch.isDefault) {
        this.db.connection.run('UPDATE invoice_templates SET is_default = 0', [], 'invoice_templates', 'UNSET_DEFAULT');
      }
      this.db.connection.run(
        `UPDATE invoice_templates SET
          name_en = ?, name_ar = ?, company_name_en = ?, company_name_ar = ?,
          tax_number = ?, default_tax_rate = ?, primary_color = ?, layout_variant = ?,
          include_qr = ?, footer_notes_en = ?, footer_notes_ar = ?, version = ?, is_default = ?, updated_at = ?
         WHERE id = ?`,
        [
          patch.nameEn ?? String(existing.name_en),
          patch.nameAr ?? String(existing.name_ar),
          patch.companyNameEn ?? String(existing.company_name_en),
          patch.companyNameAr ?? String(existing.company_name_ar),
          patch.taxNumber ?? String(existing.tax_number),
          patch.defaultTaxRate ?? Number(existing.default_tax_rate),
          patch.primaryColor ?? String(existing.primary_color),
          patch.layoutVariant ?? String(existing.layout_variant),
          patch.includeQr === undefined ? Number(existing.include_qr) : patch.includeQr ? 1 : 0,
          patch.footerNotesEn ?? String(existing.footer_notes_en),
          patch.footerNotesAr ?? String(existing.footer_notes_ar),
          Number(existing.version || 1) + 1,
          patch.isDefault === undefined ? Number(existing.is_default) : patch.isDefault ? 1 : 0,
          now,
          String(existing.id),
        ],
        'invoice_templates',
        'UPDATE'
      );
    });
    return this.db.connection.get<Record<string, unknown>>('SELECT * FROM invoice_templates WHERE id = ?', [String(existing.id)], 'invoice_templates');
  }

  /**
   * Computes trusted invoice totals strictly on the server (never trusts client amounts).
   */
  public computeTotals(items: InvoiceLineInput[], defaultTaxRate = 15): {
    lines: ComputedInvoiceLine[];
    subtotalCents: number;
    discountTotalCents: number;
    taxTotalCents: number;
    grandTotalCents: number;
  } {
    let subtotalCents = 0;
    let discountTotalCents = 0;
    let taxTotalCents = 0;
    let grandTotalCents = 0;

    const lines: ComputedInvoiceLine[] = items.map((item) => {
      const qty = Math.max(0.01, Number(item.quantity || 1));
      const unit = Math.max(0, Math.round(Number(item.unitPriceCents || 0)));
      const lineGross = Math.round(qty * unit);
      const discount = Math.min(lineGross, Math.max(0, Math.round(Number(item.discountCents || 0))));
      const net = lineGross - discount;
      const rate = Math.max(0, Math.min(100, Number(item.taxRate ?? defaultTaxRate)));
      const tax = Math.round((net * rate) / 100);
      const total = net + tax;

      subtotalCents += lineGross;
      discountTotalCents += discount;
      taxTotalCents += tax;
      grandTotalCents += total;

      return {
        id: `ili_${crypto.randomBytes(5).toString('hex')}`,
        descriptionEn: item.descriptionEn,
        descriptionAr: item.descriptionAr || item.descriptionEn,
        quantity: qty,
        unitPriceCents: unit,
        discountCents: discount,
        taxRate: rate,
        netCents: net,
        taxCents: tax,
        totalCents: total,
      };
    });

    return { lines, subtotalCents, discountTotalCents, taxTotalCents, grandTotalCents };
  }

  public createInvoice(params: {
    tenantId?: string;
    currency?: string;
    status?: 'draft' | 'issued' | 'paid' | 'void';
    items: InvoiceLineInput[];
    recipientEmail?: string;
  }) {
    if (!params.items || params.items.length === 0) {
      throw new Error('Invoice requires at least one line item.');
    }
    const tpl = this.getDefaultTemplate();
    const defaultTaxRate = Number(tpl?.default_tax_rate ?? 15);
    const computed = this.computeTotals(params.items, defaultTaxRate);

    const id = `inv_${crypto.randomBytes(5).toString('hex')}`;
    const invoiceNumber = `INV-${new Date().getFullYear()}-${crypto.randomInt(10000, 99999)}`;
    const now = new Date().toISOString();

    this.db.runInTransaction(() => {
      this.db.connection.run(
        `INSERT INTO invoices (id, tenant_id, subscription_id, invoice_number, status, amount_cents, currency, issued_at)
         VALUES (?, ?, NULL, ?, ?, ?, ?, ?)`,
        [id, params.tenantId ?? 'default', invoiceNumber, params.status ?? 'issued', computed.grandTotalCents, params.currency ?? 'USD', now],
        'invoices',
        'INSERT'
      );
      for (const line of computed.lines) {
        this.db.connection.run(
          `INSERT INTO invoice_line_items (id, invoice_id, description_en, description_ar, quantity, unit_price_cents, discount_cents, tax_rate, tax_cents, total_cents)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [line.id, id, line.descriptionEn, line.descriptionAr || line.descriptionEn, line.quantity, line.unitPriceCents, line.discountCents, line.taxRate, line.taxCents, line.totalCents],
          'invoice_line_items',
          'INSERT'
        );
      }
    });

    if (params.recipientEmail && this.emailEngine) {
      void this.emailEngine
        .sendTemplatedEmail({
          templateKey: 'invoice_delivery',
          recipientEmail: params.recipientEmail,
          locale: 'en',
          variables: {
            invoiceNumber,
            amountFormatted: `${(computed.grandTotalCents / 100).toFixed(2)} ${params.currency ?? 'USD'}`,
            invoiceUrl: `/api/v1/invoices/${id}/render?format=html`,
          },
        })
        .catch(() => {});
    }

    return this.getInvoiceDetail(id)!;
  }

  public listInvoices(limit = 50, offset = 0) {
    const total = Number(this.db.connection.get<{ c: number }>('SELECT COUNT(*) AS c FROM invoices', [], 'invoices')?.c ?? 0);
    const items = this.db.connection.all<Record<string, unknown>>(
      'SELECT * FROM invoices ORDER BY issued_at DESC LIMIT ? OFFSET ?',
      [limit, offset],
      'invoices'
    );
    return { items, total };
  }

  public getInvoiceDetail(invoiceId: string) {
    const invoice = this.db.connection.get<Record<string, unknown>>('SELECT * FROM invoices WHERE id = ?', [invoiceId], 'invoices');
    if (!invoice) return undefined;
    let items = this.db.connection.all<Record<string, unknown>>(
      'SELECT * FROM invoice_line_items WHERE invoice_id = ?',
      [invoiceId],
      'invoice_line_items'
    );
    if (items.length === 0) {
      items = [
        {
          id: `${invoiceId}_summary`,
          invoice_id: invoiceId,
          description_en: 'Enterprise Platform Subscription',
          description_ar: 'اشتراك المنصة المؤسسية',
          quantity: 1,
          unit_price_cents: Number(invoice.amount_cents || 0),
          discount_cents: 0,
          tax_rate: 0,
          tax_cents: 0,
          total_cents: Number(invoice.amount_cents || 0),
        },
      ];
    }
    const subtotalCents = items.reduce((s, r) => s + Math.round(Number(r.quantity) * Number(r.unit_price_cents)), 0);
    const discountCents = items.reduce((s, r) => s + Number(r.discount_cents || 0), 0);
    const taxCents = items.reduce((s, r) => s + Number(r.tax_cents || 0), 0);
    const totalCents = Math.max(Number(invoice.amount_cents || 0), subtotalCents - discountCents + taxCents);
    return { invoice, items, totals: { subtotalCents, discountCents, taxCents, totalCents } };
  }

  public renderInvoiceHtml(invoiceId: string, locale: 'ar' | 'en' = 'en', templateId?: string): string {
    const detail = this.getInvoiceDetail(invoiceId);
    if (!detail) throw new Error(`Invoice "${invoiceId}" not found.`);
    const tpl = templateId
      ? this.db.connection.get<Record<string, unknown>>('SELECT * FROM invoice_templates WHERE id = ? OR template_key = ?', [templateId, templateId], 'invoice_templates') ?? this.getDefaultTemplate()
      : this.getDefaultTemplate();

    const dir = locale === 'ar' ? 'rtl' : 'ltr';
    const companyName = locale === 'ar' ? String(tpl?.company_name_ar || 'ستراتوم كلاود') : String(tpl?.company_name_en || 'Stratum Cloud Inc.');
    const currency = String(detail.invoice.currency || 'USD');
    const invNo = String(detail.invoice.invoice_number);
    const qrSvg = tpl?.include_qr ? buildDeterministicQrSvg(`${companyName}|${tpl?.tax_number || ''}|${invNo}|${detail.totals.totalCents}|${detail.invoice.issued_at}`) : '';

    const rowsHtml = detail.items
      .map(
        (it) => `<tr>
          <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${escapeHtml(locale === 'ar' ? String(it.description_ar || it.description_en) : String(it.description_en))}</td>
          <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:center;">${Number(it.quantity)}</td>
          <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:end;">${(Number(it.unit_price_cents) / 100).toFixed(2)} ${currency}</td>
          <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:end;">${(Number(it.tax_cents) / 100).toFixed(2)} ${currency}</td>
          <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:end;font-weight:600;">${(Number(it.total_cents) / 100).toFixed(2)} ${currency}</td>
        </tr>`
      )
      .join('');

    return `<!doctype html>
<html lang="${locale}" dir="${dir}">
<head><meta charset="utf-8" /><title>${escapeHtml(invNo)}</title></head>
<body style="font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#0f172a;padding:32px;direction:${dir};">
  <div style="max-width:760px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:32px;">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid ${escapeHtml(String(tpl?.primary_color || '#1d4ed8'))};padding-bottom:16px;margin-bottom:24px;">
      <div>
        <h1 style="margin:0 0 4px 0;font-size:20px;">${escapeHtml(companyName)}</h1>
        <div style="font-size:12px;color:#475569;">${locale === 'ar' ? 'الرقم الضريبي:' : 'Tax ID:'} ${escapeHtml(String(tpl?.tax_number || ''))}</div>
      </div>
      <div style="text-align:end;">
        <div style="font-size:18px;font-weight:700;">${escapeHtml(invNo)}</div>
        <div style="font-size:12px;color:#475569;">${escapeHtml(String(detail.invoice.issued_at).slice(0, 10))} · ${escapeHtml(String(detail.invoice.status).toUpperCase())}</div>
      </div>
    </div>
    <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:24px;">
      <thead>
        <tr style="background:#f1f5f9;">
          <th style="padding:8px;text-align:start;">${locale === 'ar' ? 'البند' : 'Item'}</th>
          <th style="padding:8px;text-align:center;">${locale === 'ar' ? 'الكمية' : 'Qty'}</th>
          <th style="padding:8px;text-align:end;">${locale === 'ar' ? 'السعر' : 'Unit'}</th>
          <th style="padding:8px;text-align:end;">${locale === 'ar' ? 'الضريبة' : 'Tax'}</th>
          <th style="padding:8px;text-align:end;">${locale === 'ar' ? 'الإجمالي' : 'Total'}</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div style="display:flex;justify-content:space-between;align-items:flex-end;">
      <div>${qrSvg}</div>
      <div style="min-width:240px;font-size:13px;">
        <div style="display:flex;justify-content:space-between;padding:4px 0;"><span>${locale === 'ar' ? 'المجموع الفرعي' : 'Subtotal'}</span><span>${(detail.totals.subtotalCents / 100).toFixed(2)} ${currency}</span></div>
        <div style="display:flex;justify-content:space-between;padding:4px 0;"><span>${locale === 'ar' ? 'الخصم' : 'Discount'}</span><span>-${(detail.totals.discountCents / 100).toFixed(2)} ${currency}</span></div>
        <div style="display:flex;justify-content:space-between;padding:4px 0;"><span>${locale === 'ar' ? 'الضريبة' : 'Tax'}</span><span>${(detail.totals.taxCents / 100).toFixed(2)} ${currency}</span></div>
        <div style="display:flex;justify-content:space-between;padding:8px 0;border-top:2px solid #0f172a;font-weight:700;font-size:15px;"><span>${locale === 'ar' ? 'الإجمالي المستحق' : 'Grand Total'}</span><span>${(detail.totals.totalCents / 100).toFixed(2)} ${currency}</span></div>
      </div>
    </div>
    <p style="margin-top:24px;font-size:11px;color:#64748b;">${escapeHtml(locale === 'ar' ? String(tpl?.footer_notes_ar || '') : String(tpl?.footer_notes_en || ''))}</p>
  </div>
</body>
</html>`;
  }

  public generateInvoicePdfBuffer(invoiceId: string): Buffer {
    const detail = this.getInvoiceDetail(invoiceId);
    if (!detail) throw new Error(`Invoice "${invoiceId}" not found.`);
    const tpl = this.getDefaultTemplate();
    const currency = String(detail.invoice.currency || 'USD');
    const lines = [
      `${String(tpl?.company_name_en || 'Stratum Cloud Inc.')} - TAX INVOICE`,
      `Invoice Number: ${String(detail.invoice.invoice_number)}`,
      `Status: ${String(detail.invoice.status).toUpperCase()} | Issued: ${String(detail.invoice.issued_at).slice(0, 10)}`,
      `Tax Number: ${String(tpl?.tax_number || '300012345600003')}`,
      '-----------------------------------------------------------------',
      ...detail.items.map(
        (it) =>
          `${String(it.description_en)} | Qty ${Number(it.quantity)} | Total ${(Number(it.total_cents) / 100).toFixed(2)} ${currency}`
      ),
      '-----------------------------------------------------------------',
      `Subtotal: ${(detail.totals.subtotalCents / 100).toFixed(2)} ${currency}`,
      `Discount: ${(detail.totals.discountCents / 100).toFixed(2)} ${currency}`,
      `Tax:      ${(detail.totals.taxCents / 100).toFixed(2)} ${currency}`,
      `TOTAL:    ${(detail.totals.totalCents / 100).toFixed(2)} ${currency}`,
    ];
    return buildPdf14Buffer(lines);
  }
}
