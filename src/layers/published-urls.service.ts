import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as ExcelJS from 'exceljs';
import { Customer } from '../customers/customer.entity';
import { Layer30Service } from './layer30.service';
import { Layer31Service } from './layer31.service';

type Cell = string | number | { text: string; hyperlink: string };
const day = (v: unknown): string => (v ? new Date(v as any).toISOString().slice(0, 10) : '');
const link = (url: string): Cell => ({ text: url, hyperlink: url });
const safe = (s: string) => s.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'customer';

// Layers 30-34 (Business Profile Link and the four Guest Post Layers), admin side: one Excel sheet with every URL that is published for the customer.
@Injectable()
export class PublishedUrlsService {
  constructor(
    @InjectRepository(Customer) private readonly customers: Repository<Customer>,
    private readonly l30: Layer30Service,
    private readonly gp: Layer31Service,
  ) {}

  async build(customerId: string, layer: number, month?: string): Promise<{ buffer: Buffer; filename: string }> {
    if (!Number.isInteger(layer) || layer < 30 || layer > 34) throw new BadRequestException('Choose Layer 30, 31, 32, 33 or 34.');
    const cust = await this.customers.findOne({ where: { id: customerId } });
    if (!cust) throw new NotFoundException('Customer not found.');

    let cols: { header: string; key: string; width: number }[];
    let rows: Record<string, Cell>[];
    let label: string;
    let monthCode: string;
    if (layer === 30) {
      const v: any = await this.l30.view(customerId, month);
      monthCode = String(v.month || '');
      label = 'Business Profile Link';
      cols = [
        { header: 'No.', key: 'no', width: 6 }, { header: 'Network site', key: 'site', width: 34 }, { header: 'Site name', key: 'name', width: 26 },
        { header: 'Business Profile URL', key: 'url', width: 70 }, { header: 'Status', key: 'status', width: 12 },
        { header: 'Google', key: 'google', width: 26 }, { header: 'Bing', key: 'bing', width: 22 }, { header: 'Updated', key: 'updated', width: 12 },
      ];
      rows = (v.items as any[]).filter((x) => x.url).map((x) => ({
        no: x.no, site: x.site, name: x.name, url: link(x.url), status: x.status,
        google: x.index?.googleText || '', bing: x.index?.bingText || '', updated: day(x.updatedAt),
      }));
    } else {
      const v: any = await this.gp.view(layer, customerId, month);
      monthCode = String(v.month || '');
      label = 'Guest Post';
      cols = [
        { header: 'No.', key: 'no', width: 6 }, { header: 'Blog site', key: 'site', width: 34 }, { header: 'Blog name', key: 'name', width: 26 },
        { header: 'Published URL', key: 'url', width: 70 }, { header: 'Title', key: 'title', width: 50 }, { header: 'Keyword', key: 'keyword', width: 24 },
        { header: 'Category', key: 'category', width: 18 }, { header: 'Published on', key: 'published', width: 13 }, { header: 'SEO score', key: 'score', width: 10 },
        { header: 'Google', key: 'google', width: 26 }, { header: 'Bing', key: 'bing', width: 22 },
      ];
      rows = (v.posts as any[]).filter((p) => p.url && p.status === 'published').map((p) => ({
        no: p.no, site: p.site, name: p.name, url: link(p.url), title: p.title || '', keyword: p.keyword || '', category: p.category || '',
        published: day(p.publishedAt), score: p.seoScore ?? '', google: p.index?.googleText || '', bing: p.index?.bingText || '',
      }));
    }

    const wb = new ExcelJS.Workbook(); wb.creator = 'Openink Hub';
    const ws = wb.addWorksheet(`Layer ${layer} URLs`, { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = cols;
    for (const r of rows) ws.addRow(r);
    const head = ws.getRow(1);
    head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF12264A' } };
    ws.autoFilter = { from: 'A1', to: String.fromCharCode(64 + cols.length) + '1' };
    ws.getColumn('url').eachCell((c, n) => { if (n > 1) c.font = { color: { argb: 'FF1D4ED8' }, underline: true }; });
    // A note under the table: what this sheet is and how many URLs it holds.
    ws.addRow([]);
    ws.addRow([`Layer ${layer} · ${label} · ${cust.companyName || ''} · ${monthCode} · ${rows.length} published URL${rows.length === 1 ? '' : 's'}`]);
    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    return { buffer, filename: `Layer-${layer}_published-urls_${safe(cust.companyName || '')}_${monthCode || 'month'}.xlsx` };
  }
}
