import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as ExcelJS from 'exceljs';
import { In, Repository } from 'typeorm';
import { EmailContact } from './email-contact.entity';

export const CONTACT_CATEGORIES = ['Investor', 'Incubator', 'Startup'] as const;
export type ContactCategory = (typeof CONTACT_CATEGORIES)[number];

const EMAIL_RE = /^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$/;
const PERSONAL_RE = /@(gmail|googlemail|yahoo|ymail|hotmail|outlook|live|icloud|me|aol|rediffmail|protonmail|proton|msn)\./i;

/** Which of the three categories a sheet name / group text means; null = not one of them (e.g. "Company (SEO prospect)"). */
export function categoryOf(s: string): ContactCategory | null {
  const t = String(s || '').toLowerCase();
  if (!t || /seo prospect/.test(t)) return null;
  if (/investor|venture|\bvc\b|angel/.test(t)) return 'Investor';
  if (/incubat|accelerat/.test(t)) return 'Incubator';
  if (/start-?up/.test(t)) return 'Startup';
  return null;
}

const cell = (v: any): string => {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') {
    if (Array.isArray(v.richText)) return v.richText.map((r: any) => r.text).join('').trim();
    if ('text' in v) return String(v.text ?? '').trim();
    if ('result' in v) return String(v.result ?? '').trim();
    return '';
  }
  return String(v).trim();
};

export interface ImportResult {
  added: number; updated: number; unchanged: number; moved: number; invalid: number; duplicatesInFile: number;
  skipped: { label: string; rows: number }[];
  byCategory: Record<string, number>;
  sheets: string[];
}

// The Email Marketing contact directory (Investor / Incubator / Startup), updated by Excel upload: new addresses are added, an address that is
// already there is updated (name, phone, category), nothing is deleted by an upload.
@Injectable()
export class EmailDirectoryService {
  constructor(@InjectRepository(EmailContact) private readonly repo: Repository<EmailContact>) {}

  private cat(c?: string): ContactCategory | null { const x = CONTACT_CATEGORIES.find((k) => k.toLowerCase() === String(c || '').toLowerCase()); return x || null; }

  async overview(category?: string, q?: string, page = 1) {
    const rows: { category: string; mailbox: string; n: string }[] = await this.repo.createQueryBuilder('c').select('c.category', 'category').addSelect('c.mailbox', 'mailbox').addSelect('COUNT(*)', 'n').groupBy('c.category').addGroupBy('c.mailbox').getRawMany();
    const counts: Record<string, { total: number; personal: number; company: number }> = {};
    for (const k of CONTACT_CATEGORIES) counts[k] = { total: 0, personal: 0, company: 0 };
    for (const r of rows) { const o = counts[r.category]; if (!o) continue; const n = Number(r.n) || 0; o.total += n; if (r.mailbox === 'personal') o.personal += n; else o.company += n; }
    const last = await this.repo.createQueryBuilder('c').select('MAX(c.updatedAt)', 'at').getRawOne();
    const size = 50, cat = this.cat(category), term = String(q || '').trim();
    const qb = this.repo.createQueryBuilder('c');
    if (cat) qb.andWhere('c.category = :cat', { cat });
    if (term) qb.andWhere('(c.email LIKE :t OR c.name LIKE :t OR c.phone LIKE :t)', { t: `%${term.replace(/[%_]/g, '')}%` });
    const total = await qb.getCount();
    const pages = Math.max(1, Math.ceil(total / size));
    const p = Math.min(Math.max(1, Math.floor(page) || 1), pages);
    const items = await qb.orderBy('c.category', 'ASC').addOrderBy('c.email', 'ASC').skip((p - 1) * size).take(size).getMany();
    const sup: { status: string; n: string }[] = await this.repo.createQueryBuilder('c').select('c.status', 'status').addSelect('COUNT(*)', 'n').where("c.status <> 'active'").groupBy('c.status').getRawMany();
    const suppressed = { unsubscribed: 0, bounced: 0 }; for (const r of sup) if (r.status in suppressed) (suppressed as any)[r.status] = Number(r.n) || 0;
    return { counts, suppressed, lastUpdated: last?.at || null, page: p, pages, total, items: items.map((i) => ({ id: i.id, email: i.email, category: i.category, name: i.name, phone: i.phone, mailbox: i.mailbox, status: i.status, updatedAt: i.updatedAt })) };
  }

  /** Reads the workbook (one sheet per group, or a "group" column) and adds / updates the contacts. `forced` puts every row into one category. */
  async importWorkbook(buf: Buffer, forced?: string): Promise<ImportResult> {
    const force = forced ? this.cat(forced) : null;
    if (forced && !force) throw new BadRequestException('Category must be Investor, Incubator or Startup.');
    const wb = new ExcelJS.Workbook();
    try { await wb.xlsx.load(buf as any); } catch { throw new BadRequestException('The file is not a readable Excel (.xlsx) workbook.'); }
    const res: ImportResult = { added: 0, updated: 0, unchanged: 0, moved: 0, invalid: 0, duplicatesInFile: 0, skipped: [], byCategory: {}, sheets: [] };
    const skip = new Map<string, number>();
    const rows = new Map<string, { email: string; category: ContactCategory; name: string; phone: string }>();
    for (const ws of wb.worksheets) {
      // header row: the first of the first 5 rows that has an "email" column
      let head = 0; const col: Record<string, number> = {};
      for (let r = 1; r <= Math.min(5, ws.rowCount) && !head; r++) {
        const row = ws.getRow(r); const m: Record<string, number> = {};
        row.eachCell((c, i) => {
          const h = cell(c.value).toLowerCase();
          if (/^(e-?mail( address)?|mail)$/.test(h)) m.email = i;
          else if (/^(name|company|organi[sz]ation|contact( name)?)$/.test(h) && !m.name) m.name = i;
          else if (/^(phone|mobile|tel(ephone)?|contact (no|number))/.test(h)) m.phone = i;
          else if (/^(group|category|type)$/.test(h)) m.group = i;
        });
        if (m.email) { head = r; Object.assign(col, m); }
      }
      if (!head) continue;
      res.sheets.push(ws.name);
      const sheetCat = categoryOf(ws.name);
      for (let r = head + 1; r <= ws.rowCount; r++) {
        const row = ws.getRow(r);
        const email = cell(row.getCell(col.email).value).replace(/^mailto:/i, '').trim().toLowerCase();
        if (!email) continue;
        const grp = col.group ? cell(row.getCell(col.group).value) : '';
        const label = grp || ws.name;
        const category = force || categoryOf(grp) || (grp ? null : sheetCat);
        if (!category) { skip.set(label, (skip.get(label) || 0) + 1); continue; }
        if (!EMAIL_RE.test(email) || email.length > 190) { res.invalid++; continue; }
        if (rows.has(email)) { res.duplicatesInFile++; }
        const prev = rows.get(email);
        const name = (col.name ? cell(row.getCell(col.name).value) : '').replace(/^.{0,20}consumer mailbox domain$/i, '').slice(0, 400) || prev?.name || '';
        const phone = (col.phone ? cell(row.getCell(col.phone).value) : '').slice(0, 60) || prev?.phone || '';
        rows.set(email, { email, category, name, phone });
      }
    }
    if (!res.sheets.length) throw new BadRequestException('No sheet with an "email" column was found. Columns: email, name, phone (and optionally group).');
    res.skipped = [...skip].map(([label, n]) => ({ label, rows: n }));
    const list = [...rows.values()];
    for (let i = 0; i < list.length; i += 500) {
      const chunk = list.slice(i, i + 500);
      const have = new Map((await this.repo.find({ where: { email: In(chunk.map((c) => c.email)) } })).map((e) => [e.email, e]));
      const add: Partial<EmailContact>[] = []; const upd: EmailContact[] = [];
      for (const c of chunk) {
        res.byCategory[c.category] = (res.byCategory[c.category] || 0) + 1;
        const e = have.get(c.email);
        const mailbox = PERSONAL_RE.test(c.email) ? 'personal' : 'company';
        if (!e) { add.push({ email: c.email, category: c.category, name: c.name || null, phone: c.phone || null, mailbox }); continue; }
        let changed = false;
        if (e.category !== c.category) { e.category = c.category; res.moved++; changed = true; }
        if (c.name && e.name !== c.name) { e.name = c.name; changed = true; }
        if (c.phone && e.phone !== c.phone) { e.phone = c.phone; changed = true; }
        if (e.mailbox !== mailbox) { e.mailbox = mailbox; changed = true; }
        if (changed) upd.push(e); else res.unchanged++;
      }
      if (add.length) { await this.repo.insert(add); res.added += add.length; }
      if (upd.length) { await this.repo.save(upd); res.updated += upd.length; }
    }
    return res;
  }

  /** The directory as an .xlsx with one sheet per category (same columns the upload reads, so it can be edited and uploaded again). */
  async exportXlsx(category?: string): Promise<{ buffer: Buffer; filename: string }> {
    const only = this.cat(category);
    const wb = new ExcelJS.Workbook();
    for (const k of only ? [only] : CONTACT_CATEGORIES) {
      const ws = wb.addWorksheet(k);
      ws.columns = [{ header: 'email', key: 'email', width: 38 }, { header: 'name', key: 'name', width: 48 }, { header: 'phone', key: 'phone', width: 20 }, { header: 'group', key: 'group', width: 14 }];
      ws.getRow(1).font = { bold: true, name: 'Arial' };
      const all = await this.repo.find({ where: { category: k }, order: { email: 'ASC' } });
      for (const c of all) ws.addRow({ email: c.email, name: c.name || '', phone: c.phone || '', group: k });
      ws.views = [{ state: 'frozen', ySplit: 1 }];
    }
    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    return { buffer, filename: `Openink_Email_directory_${only ? only + '_' : ''}${new Date().toISOString().slice(0, 10)}.xlsx` };
  }
}
