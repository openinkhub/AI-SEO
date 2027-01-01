import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as ExcelJS from 'exceljs';
import { existsSync } from 'fs';
import { join } from 'path';
import { Customer } from '../customers/customer.entity';
import { assemble, docxToHtml, plain, DocxImage } from './docx-article';
import { StorageService } from '../page-images/storage.service';
import { Layer31Post } from './layer31.entities';
import { Layer31Plan, planValues } from './layer31-plan';
import { validateLightProfile } from '../customers/profile-required';
import { GUEST_LAYERS, Layer31Service } from './layer31.service';
import { LayersService } from './layers.service';
import { SERVICE_PLANS } from '../portal/service-plans';
import { norm, slugWithKeyphrase } from './cluster.plan';

// Guest Post sheet (Layers 31-36): the Admin downloads the plan sheet with the customer's seed keywords and website pages already filled in,
// writes the articles, then uploads the finished sheet together with the Word files. Every rule here is fixed (no AI): cells are read by
// position, a Word file belongs to the blog whose number starts its file name (e.g. 05-best-bike.docx), and the planned links are placed
// into the article text.

// Keyword + page pairs per plan come from the plan list (Guest Post 10/20/40/60 = 2/4/8/12; repeats allowed).
const slotsOf = (layer: number): number => SERVICE_PLANS.find((p) => p.guestPostLayer === layer)?.slots ?? 0;
// The sheet template file of each Layer (Guest Post 30 uses the 40-blog template: its last ten blog rows stay empty).
const TEMPLATE_SIZE: Record<number, number> = { 31: 10, 32: 20, 33: 40, 34: 50, 35: 10, 36: 10 };
const MAX_DOC = 8 * 1024 * 1024;

export interface SheetRowResult {
  no: number; site: string; result: 'saved' | 'partial' | 'blocked' | 'skipped'; score?: number; words?: number; problems: string[]; warnings: string[];
}
export interface SheetImportResult { saved: number; partial: number; blocked: number; skipped: number; rows: SheetRowResult[]; notes: string[] }

const list = (v: unknown): string[] => {
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  if (typeof v === 'string') return v.split('\n').map((x) => x.trim()).filter(Boolean);
  return [];
};
function txt(c: ExcelJS.Cell | undefined): string {
  if (!c) return '';
  const v: any = c.value;
  if (v == null) return '';
  if (typeof v === 'object') {
    if (v instanceof Date) return v.toISOString();
    if ('result' in v && v.result != null) return String(typeof v.result === 'object' && v.result?.error ? '' : v.result).trim();
    if ('richText' in v) return (v.richText as { text: string }[]).map((r) => r.text).join('').trim();
    if ('text' in v) return String(v.text ?? '').trim();
    if ('hyperlink' in v) return String(v.hyperlink).trim();
    return '';
  }
  return String(v).trim();
}
const pageName = (u: string): string => {
  try {
    const p = new URL(u).pathname.replace(/\/+$/, '');
    if (!p) return 'Home';
    return decodeURIComponent(p.split('/').pop() || 'Page').replace(/[-_]+/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
  } catch { return 'Page'; }
};

@Injectable()
export class GuestSheetService {
  constructor(
    private readonly gp: Layer31Service,
    private readonly layers: LayersService,
    @InjectRepository(Layer31Post) private readonly repo: Repository<Layer31Post>,
    @InjectRepository(Layer31Plan) private readonly plans: Repository<Layer31Plan>,
    @InjectRepository(Customer) private readonly customers: Repository<Customer>,
    private readonly storage: StorageService,
  ) {}

  // The picture found in the Word file becomes the featured image: stored on the public image storage, its address is what the guest sites receive.
  private async saveImage(customerId: string, no: number, img: DocxImage | null, name?: string | null): Promise<{ url: string | null; warning: string | null }> {
    if (!img) return { url: null, warning: null };
    try {
      // Descriptive file name (the audit checks it): words of the slug/keyword, then the blog number.
      const base = String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/g, '');
      const put = await this.storage.put(customerId, `${base ? base + '-' : 'guest-blog-'}${no}.${img.ext}`, img.buffer, img.contentType, 'guest-images');
      const url = put.url.startsWith('/') ? `${(process.env.ENGINE_PUBLIC_URL || 'https://engine.openinkhub.cloud').replace(/\/+$/, '')}${put.url}` : put.url;
      return { url: url.slice(0, 500), warning: null };
    } catch (e: any) {
      return { url: null, warning: `The picture in the Word file could not be stored: ${String(e?.response?.message || e?.message || e).slice(0, 200)}` };
    }
  }

  private noImageWarning(note: string | null): string {
    return note ? `${note} The guest sites reject an article without a featured image.` : 'No picture found in the Word file. Insert the featured image in the Word file (the first picture is used) and upload it again; the guest sites reject an article without one.';
  }

  private templatePath(layer: number): string {
    const n = TEMPLATE_SIZE[layer];
    if (!n) throw new BadRequestException('Unknown guest post layer.');
    const f = join(__dirname, '..', '..', 'assets', 'guest-post-templates', `Guest-Post-${n}_Topical-Authority-Cluster-Template.xlsx`);
    if (!existsSync(f)) throw new BadRequestException('The sheet template is not installed on the server.');
    return f;
  }

  // What the customer gave at onboarding: n seed keywords and n website pages (keyword #k belongs to page #k).
  private async onboarding(layer: number, customerId: string, rowCount = 0) {
    const c = await this.customers.findOne({ where: { id: customerId } });
    if (!c) throw new BadRequestException('Customer not found.');
    const slots = rowCount ? Math.ceil(rowCount / 5) : slotsOf(layer); // five blogs per keyword + page pair
    const prof = (c.profile || {}) as Record<string, unknown>;
    const kws = list(prof.seed_keywords); const pages = list(prof.target_pages);
    // The same rules as the registration form (author, business details, exact pair counts): an older customer must update first.
    const problems = validateLightProfile(prof, false, slots, true);
    if (problems.length) throw new BadRequestException(`The registration details are not complete (${problems.slice(0, 6).join('; ')}${problems.length > 6 ? '; â€¦' : ''}). Ask the customer to update them (Layer 1, "Send again"), or fill them in Layer 1, then download the sheet.`);
    if (kws.length < slots || pages.length < slots) {
      throw new BadRequestException(`Onboarding is not complete: Guest Post ${slots * 5} needs ${slots} seed keyword(s) and ${slots} website page(s) (found ${kws.length} keyword(s), ${pages.length} page(s)). Complete the registration details first.`);
    }
    return { c, prof, slots, kws: kws.slice(0, slots), pages: pages.slice(0, slots) };
  }

  async download(layer: number, customerId: string, month?: string): Promise<{ buffer: Buffer; filename: string }> {
    await this.gp.mustBeSelected(layer, customerId);
    const p = await this.gp.monthOf(customerId, month);
    const { c, prof, slots, kws, pages } = await this.onboarding(layer, customerId, (await this.gp.ensure(layer, p)).length);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(this.templatePath(layer));
    const name = String(prof.brand_name || prof.legal_name || c.companyName || '').trim();
    const dash = wb.getWorksheet('Dashboard')!;
    dash.getCell('B4').value = name; dash.getCell('B5').value = c.website || String(prof.domain || '');
    dash.getCell('B7').value = p.monthIndex;
    dash.getCell('B8').value = [prof.town, prof.state, prof.country].map((x) => String(x || '').trim()).filter(Boolean).join(', ');
    const seg = list(prof.target_customer_segments).join('; '); if (seg) dash.getCell('B9').value = seg;
    const ks = wb.getWorksheet('01 Keywords')!; const ps = wb.getWorksheet('02 Website Pages')!;
    for (let i = 0; i < slots; i++) {
      ks.getCell(5 + i, 2).value = kws[i];
      ps.getCell(4 + i, 2).value = pageName(pages[i]);
      ps.getCell(4 + i, 4).value = pages[i];
    }
    const bd = wb.getWorksheet('Business Details');
    if (bd) {
      const v = (k: string) => (Array.isArray(prof[k]) ? (prof[k] as unknown[]).map((x) => String(x).trim()).filter(Boolean).join('; ') : String(prof[k] ?? '').trim());
      ['industry', 'business_domain', 'sector', 'primary_business_category', 'secondary_business_categories', 'business_model', 'service_area', 'areas_served', 'country', 'state', 'town']
        .forEach((k, i) => { bd.getCell(4 + i, 2).value = v(k); });
    }
    // The featured image now comes from the picture inside each Word file: the old Image URL column is hidden and emptied (not deleted: other tabs refer to the columns after it).
    const bm = wb.getWorksheet('03 Blog Master');
    if (bm) { for (let r = 1; r <= 40; r++) { if (String(bm.getCell(r, 15).value || '').toLowerCase().includes('image url')) { bm.getCell(r, 15).value = '(not used)'; break; } } bm.getColumn(15).hidden = true; }
    // The guest sites allow ONE link to the customer's page and ONE external editorial link: the extra planner columns are hidden and marked unused.
    const lp = wb.getWorksheet('04 Link Plan');
    if (lp) {
      for (let r = 1; r <= 12; r++) {
        if (String(lp.getCell(r, 1).value || '') !== 'Blog #') continue;
        lp.getCell(r, 10).value = 'Outbound Link URL (the ONLY external link)';
        for (const c of [12, 14, 15, 16]) lp.getCell(r, c).value = '(not used)';
        lp.getCell(r, 13).value = 'Source Name / Publisher (plain text, not linked)';
        break;
      }
      for (const c of [12, 14, 15, 16]) lp.getColumn(c).hidden = true;
    }
    // The template files carry the site list they were made with: write this month's own sites (and their reference formulas) into "03 Blog Master",
    // so a changed site list, or a month that kept its earlier sites, still matches what the import expects.
    const mine = await this.gp.ensure(layer, p);
    if (bm) {
      let hr = 0; for (let r = 1; r <= 30; r++) { if (txt(bm.getCell(r, 1)) === 'Blog #') { hr = r; break; } }
      if (hr) {
        const pre = GUEST_LAYERS[layer].prefix;
        for (let i = mine.length; i < TEMPLATE_SIZE[layer]; i++) { bm.getCell(hr + 1 + i, 2).value = null; bm.getCell(hr + 1 + i, 3).value = null; }
        mine.forEach((row, i) => {
          bm.getCell(hr + 1 + i, 2).value = row.site;
          const sl = row.site.replace(/^https?:\/\//, '').replace(/[^a-z0-9]+/gi, '-').replace(/-+$/, '').toLowerCase();
          bm.getCell(hr + 1 + i, 3).value = { formula: '"' + pre + '-m"&Dashboard!$B$7&"-' + sl + '"' };
        });
      }
    }
    const meta = wb.addWorksheet('Meta'); meta.state = 'veryHidden';
    meta.getRow(1).values = ['AISEO-GP', layer, customerId, p.monthIndex];
    wb.calcProperties.fullCalcOnLoad = true;
    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    const slug = (name || 'customer').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'customer';
    return { buffer, filename: `Guest-Post-${mine.length}_${slug}_M${p.monthIndex}.xlsx` };
  }

  // The permanent copy of the plan details (own table, shown to the Admin): written every time the sheet or a Word file is saved.
  private async savePlan(row: Layer31Post, no: number): Promise<void> {
    if (!row.sheet) return;
    try {
      const cur = await this.plans.findOne({ where: { projectId: row.projectId, layerNo: row.layerNo, site: row.site } });
      const vals = planValues(row.sheet as Record<string, any>);
      await this.plans.save(this.plans.create({ ...(cur || {}), customerId: row.customerId, projectId: row.projectId, monthIndex: row.monthIndex, layerNo: row.layerNo, blogNo: no, site: row.site, ...vals }));
    } catch { /* the post itself is saved; the table is a second copy */ }
  }

  // Moves the Target Website Page of the blogs that point to `from` over to `to`: the link in the article and in the saved Word text, the sheet value and the plan table.
  // A blog that is already live is marked "changed, not on the guest site yet" and its sign-off is cleared (the text changed); nothing is sent to a guest site here.
  async retarget(layer: number, customerId: string, month: string | undefined, body: { from?: string; to?: string }) {
    const from = String(body?.from || '').trim(); const to = String(body?.to || '').trim();
    if (!/^https?:\/\/[^\s"<>]+$/i.test(from) || !/^https?:\/\/[^\s"<>]+$/i.test(to)) throw new BadRequestException('Give the old and the new page as full https addresses.');
    await this.gp.mustBeSelected(layer, customerId);
    const p = await this.gp.monthOf(customerId, month);
    const rows = await this.gp.ensure(layer, p);
    const host = await this.gp.host(customerId);
    const n = (u: string) => u.trim().replace(/&amp;/g, '&').replace(/\/+$/, '').toLowerCase();
    const swap = (html: string): { out: string; c: number } => { let c = 0; const out = html.replace(/(<a\b[^>]*href=")([^"]*)(")/gi, (m, a1: string, u: string, b1: string) => (n(u) === n(from) ? (c++, a1 + to.replace(/&/g, '&amp;') + b1) : m)); return { out, c }; };
    const changed: { no: number; links: number; live: boolean }[] = [];
    for (const row of rows) {
      const sh = (row.sheet || {}) as Record<string, any>;
      if (!row.sheet || n(String(sh.targetUrl || '')) !== n(from)) continue;
      const no = rows.indexOf(row) + 1;
      const a1 = row.content ? swap(row.content) : { out: row.content, c: 0 };
      const d1 = typeof sh.docHtml === 'string' ? swap(sh.docHtml) : { out: sh.docHtml, c: 0 };
      row.content = a1.out || null;
      const live = row.status === 'published';
      row.sheet = { ...sh, targetUrl: to, docHtml: d1.out ?? null, editorial: null, lastAudit: null, lastCheck: null, ...(live ? { liveDirty: true } : {}) };
      const m = this.gp.metricsOf(row, host); row.metrics = m; row.seoScore = m.score;
      await this.repo.save(row);
      await this.savePlan(row, no);
      changed.push({ no, links: a1.c, live });
    }
    return { changed: changed.length, posts: changed };
  }

  // Slug fix: the address of a blog must hold the whole keyphrase (slugWithKeyphrase: keyphrase + up to 3 title words). Only blogs whose
  // sheet slug misses a keyphrase word are changed (or those named in body.nos). body.dry = true only lists the changes. Nothing is sent to
  // the guest sites: a published blog is marked "changed, not on the guest site yet", and "Update live" then moves it (the old address redirects).
  async reslug(layer: number, customerId: string, month: string | undefined, body: { nos?: number[]; dry?: boolean }) {
    await this.gp.mustBeSelected(layer, customerId);
    const p = await this.gp.monthOf(customerId, month);
    const rows = await this.gp.ensure(layer, p);
    const only = Array.isArray(body?.nos) ? body.nos.map(Number) : null;
    const stop = new Set(['in', 'of', 'the', 'a', 'an', 'to', 'for', 'and']);
    const out: { no: number; from: string; to: string; live: boolean }[] = [];
    for (const row of rows) {
      const sh = (row.sheet || {}) as Record<string, any>;
      const no = rows.indexOf(row) + 1;
      if (!row.sheet || !row.title || !row.keyword || (only && !only.includes(no))) continue;
      const cur = String(sh.slug || '').trim().toLowerCase();
      const toks = norm(row.keyword).split(' ').filter((w) => w && !stop.has(w));
      if (!only && cur && toks.every((w) => cur.includes(w))) continue;
      const to = slugWithKeyphrase(row.title, row.keyword);
      if (!to || to === cur) continue;
      const live = row.status === 'published';
      out.push({ no, from: cur, to, live });
      if (body?.dry) continue;
      row.sheet = { ...sh, slug: to, lastAudit: null, lastCheck: null, ...(live ? { liveDirty: true } : {}) };
      await this.repo.save(row);
      await this.savePlan(row, no);
    }
    return { dry: !!body?.dry, changed: out.length, posts: out };
  }

  // One Word file for one blog (the Upload button in its table row): uses the plan details already saved from the sheet.
  async importDoc(layer: number, customerId: string, month: string | undefined, no: number, file: { originalname: string; buffer: Buffer }, live = false): Promise<SheetRowResult> {
    await this.gp.mustBeSelected(layer, customerId);
    const p = await this.gp.monthOf(customerId, month);
    const existing = await this.gp.ensure(layer, p);
    const sites = existing.map((r) => r.site);
    if (!Number.isInteger(no) || no < 1 || no > sites.length) throw new BadRequestException(`Blog number must be 1-${sites.length}.`);
    const { kws, pages } = await this.onboarding(layer, customerId, (await this.gp.ensure(layer, p)).length);
    const row = existing[no - 1];
    if (row.status === 'published' && !live) throw new BadRequestException(`Blog ${no} is already published; it is not changed. To replace the text of a live post, use "Replace (update live)" and then "Update live post".`);
    const sh = row.sheet as Record<string, any> | null;
    if (!sh) throw new BadRequestException(`Blog ${no} has no plan details yet. Upload the sheet (Excel) above first, then upload the Word file here.`);
    if (!/\.docx$/i.test(file.originalname)) throw new BadRequestException('Choose a Word file (.docx).');
    if (!(file.buffer.length > 4 && file.buffer[0] === 0x50 && file.buffer[1] === 0x4b)) throw new BadRequestException(`"${file.originalname}" is not a valid Word (.docx) file.`);
    if (file.buffer.length > MAX_DOC) throw new BadRequestException(`"${file.originalname}" is larger than 8 MB.`);
    let html = ''; let docTitle: string | null = null; let dimg: DocxImage | null = null; let dnote: string | null = null;
    try { const r = await docxToHtml(file.buffer); html = r.html; docTitle = r.title; dimg = r.image; dnote = r.imageNote; } catch { throw new BadRequestException(`"${file.originalname}" could not be read.`); }
    if (plain(html).length < 100) throw new BadRequestException(`"${file.originalname}" has no article text.`);
    const prim = Number(sh.primary);
    const plan = {
      anchorText: String(sh.anchorText || ''), targetUrl: String(sh.targetUrl || (prim >= 1 && prim <= pages.length ? pages[prim - 1] : '')), nofollow: /no\s*follow/i.test(String(sh.linkType || '')),
      placement: String(sh.placement || ''), page2Url: String(sh.page2Url || ''), anchor2: String(sh.anchor2 || ''),
      outboundUrl: String(sh.outboundUrl || ''), outboundAnchor: String(sh.outboundAnchor || ''), sourceUrl: String(sh.sourceUrl || ''), sourceName: String(sh.sourceName || ''),
      faq: Array.isArray(sh.faq) ? (sh.faq as { q: string; a: string }[]) : [],
    };
    const a = assemble(html, plan);
    if (a.problems.length) throw new BadRequestException(`Blog ${no}: ${a.problems.join(' ')}`);
    const host = await this.gp.host(customerId);
    if (!row.title || (live && row.status === 'published' && docTitle)) row.title = (docTitle || '').slice(0, 300) || null; // a live post takes the title of the revised Word file
    if (!row.keyword && prim >= 1 && prim <= kws.length) row.keyword = kws[prim - 1].slice(0, 120);
    const im = await this.saveImage(customerId, no, dimg, String(sh.slug || row.keyword || '')); if (im.url) row.imageUrl = im.url;
    row.content = a.html.slice(0, 400000);
    row.sheet = { ...sh, docFile: file.originalname, docHtml: html.slice(0, 400000), docTitle, docImageAlt: dimg?.alt || (sh.docImageAlt as string) || null, uploadedAt: new Date().toISOString(), editorial: null, lastAudit: null, ...(row.status === 'published' ? { liveDirty: true } : {}) }; // new text: it is reviewed again; a live post waits for "Update live post"
    const m = this.gp.metricsOf(row, host);
    row.metrics = m; row.seoScore = m.score;
    row.message = null; if (row.status === 'error') row.status = 'draft';
    await this.repo.save(row);
    await this.savePlan(row, no);
    if (row.status !== 'published') await this.layers.markInProgress(customerId, p.monthIndex, layer);
    const res: SheetRowResult = { no, site: row.site, result: 'saved', score: m.score, words: m.words, problems: [], warnings: [...a.warnings] };
    if (row.status === 'published') res.warnings.push('Saved, but not on the guest site yet: sign off the internal review, then press "Update live post".');
    if (im.warning) res.warnings.push(im.warning);
    if (!row.imageUrl) res.warnings.push(this.noImageWarning(dnote));
    if (m.score < 70) res.warnings.push(`SEO score ${m.score} is below 70, so â€œPublish all ready postsâ€ will not send it. Fix the checks marked red in the editor, or use Publish anyway.`);
    return res;
  }

  async importFiles(layer: number, customerId: string, month: string | undefined, files: { originalname: string; buffer: Buffer }[], live = false): Promise<SheetImportResult> {
    await this.gp.mustBeSelected(layer, customerId);
    const p = await this.gp.monthOf(customerId, month);
    const { kws, pages } = await this.onboarding(layer, customerId, (await this.gp.ensure(layer, p)).length);
    const sheets = files.filter((f) => /\.xlsx$/i.test(f.originalname));
    const docs = files.filter((f) => /\.docx$/i.test(f.originalname));
    const other = files.filter((f) => !/\.(xlsx|docx)$/i.test(f.originalname));
    if (sheets.length !== 1) throw new BadRequestException(sheets.length ? 'Upload one sheet (.xlsx) at a time.' : 'The sheet (.xlsx) is missing. Choose the Excel sheet; the Word files are uploaded one by one in the blog rows.');
    const notes: string[] = [];
    if (other.length) notes.push(`Ignored (not .xlsx or .docx): ${other.map((f) => f.originalname).join(', ')}`);
    const isZip = (b: Buffer) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b;
    const wb = new ExcelJS.Workbook();
    if (!isZip(sheets[0].buffer)) throw new BadRequestException('The sheet is not a valid Excel (.xlsx) file.');
    try { await wb.xlsx.load(sheets[0].buffer as any); } catch { throw new BadRequestException('The sheet could not be read. Save it again as .xlsx from Excel and retry.'); }
    const meta = wb.getWorksheet('Meta');
    if (!meta || txt(meta.getCell('A1')) !== 'AISEO-GP') throw new BadRequestException('This is not a sheet downloaded from a Guest Post Layer. Download the sheet from this Layer and use it.');
    if (Number(txt(meta.getCell('B1'))) !== layer || txt(meta.getCell('C1')) !== customerId) throw new BadRequestException('This sheet was downloaded for a different customer or Layer.');
    if (Number(txt(meta.getCell('D1'))) !== p.monthIndex) throw new BadRequestException(`This sheet is for month M${txt(meta.getCell('D1'))}, but M${p.monthIndex} is selected.`);
    const master = wb.getWorksheet('03 Blog Master'); const link = wb.getWorksheet('04 Link Plan'); const faqWs = wb.getWorksheet('05 FAQ'); const kwWs = wb.getWorksheet('01 Keywords');
    if (!master || !link || !faqWs || !kwWs) throw new BadRequestException('The sheet is missing a tab (03 Blog Master, 04 Link Plan, 05 FAQ). Use the downloaded sheet without deleting tabs.');
    const header = (ws: ExcelJS.Worksheet, first: string): number => {
      for (let r = 1; r <= 30; r++) if (txt(ws.getCell(r, 1)) === 'Blog #' && txt(ws.getCell(r, 5)).startsWith(first)) return r;
      throw new BadRequestException(`Tab "${ws.name}" has been changed: its header row was not found.`);
    };
    const mh = header(master, 'Blog Title'); const lh = header(link, 'Target');
    const fh = (() => { for (let r = 1; r <= 30; r++) if (txt(faqWs.getCell(r, 1)) === 'Blog #') return r; throw new BadRequestException('Tab "05 FAQ" has been changed: its header row was not found.'); })();
    // Seed keywords in the sheet must be the customer's own (a changed keyword would break the keyword/URL pairing).
    for (let i = 0; i < kws.length; i++) {
      const s = txt(kwWs.getCell(5 + i, 2));
      if (s && s.toLowerCase() !== kws[i].toLowerCase()) notes.push(`Seed keyword ${i + 1} in the sheet ("${s}") differs from onboarding ("${kws[i]}"). The onboarding keyword is used.`);
    }
    const faqs = new Map<number, { q: string; a: string }[]>();
    for (let r = fh + 1; r <= faqWs.rowCount; r++) {
      const no = parseInt(txt(faqWs.getCell(r, 1)), 10); const q = txt(faqWs.getCell(r, 4)); const a = txt(faqWs.getCell(r, 5));
      if (!no || (!q && !a)) continue;
      if (!faqs.has(no)) faqs.set(no, []);
      faqs.get(no)!.push({ q, a });
    }
    const docByNo = new Map<number, { originalname: string; buffer: Buffer }[]>();
    for (const d of docs) {
      const m = /^\s*0*(\d{1,3})\s*[-_ .]/.exec(d.originalname.replace(/^.*[\\/]/, ''));
      if (!m) { notes.push(`"${d.originalname}": the file name must start with the blog number, e.g. 05-best-bike.docx. Not used.`); continue; }
      const k = parseInt(m[1], 10);
      if (!docByNo.has(k)) docByNo.set(k, []);
      docByNo.get(k)!.push(d);
    }
    const existing = await this.gp.ensure(layer, p);
    const sites = existing.map((r) => r.site);
    for (const k of docByNo.keys()) if (k < 1 || k > sites.length) notes.push(`A Word file starts with ${k}, but this plan has blogs 1-${sites.length}. Not used.`);
    const out: SheetImportResult = { saved: 0, partial: 0, blocked: 0, skipped: 0, rows: [], notes };
    let touchedDraft = false;
    const host = await this.gp.host(customerId);
    for (let no = 1; no <= sites.length; no++) {
      const site = sites[no - 1];
      const row = existing[no - 1];
      const mr = mh + no; const lr = lh + no;
      const mTxt = (col: number) => txt(master.getCell(mr, col)); const lTxt = (col: number) => txt(link.getCell(lr, col));
      if (parseInt(txt(master.getCell(mr, 1)), 10) !== no || mTxt(2) !== site) {
        out.rows.push({ no, site, result: 'blocked', problems: ['Row order in "03 Blog Master" was changed (blog number or site does not match). Use the downloaded sheet as it is.'], warnings: [] });
        out.blocked++; continue;
      }
      const dlist = docByNo.get(no) || [];
      const title0 = mTxt(5);
      const stored = !dlist.length && typeof row.sheet?.docHtml === 'string' && !!row.sheet.docHtml; // Word file uploaded earlier from the row button: re-used when the sheet is uploaded again
      if (!title0 && !dlist.length && !stored) continue; // nothing prepared for this blog yet
      const res: SheetRowResult = { no, site, result: 'saved', problems: [], warnings: [] };
      out.rows.push(res);
      if (row.status === 'published' && !live) { res.result = 'skipped'; res.warnings.push('Already published, left unchanged.'); out.skipped++; continue; }
      const wasLive = row.status === 'published';
      const prim = parseInt(mTxt(9), 10);
      if (!prim || prim < 1 || prim > kws.length) res.problems.push(`Primary # must be 1-${kws.length}.`);
      if (dlist.length > 1) res.problems.push(`More than one Word file starts with ${no}: ${dlist.map((d) => d.originalname).join(', ')}.`);
      let html = ''; let docTitle: string | null = null; let dimg: DocxImage | null = null; let dnote: string | null = null;
      if (stored) { html = String(row.sheet!.docHtml); docTitle = (row.sheet!.docTitle as string) || null; }
      if (dlist.length === 1) {
        const d = dlist[0];
        if (!isZip(d.buffer)) res.problems.push(`"${d.originalname}" is not a valid Word (.docx) file.`);
        else if (d.buffer.length > MAX_DOC) res.problems.push(`"${d.originalname}" is larger than 8 MB.`);
        else {
          try { const r = await docxToHtml(d.buffer); html = r.html; docTitle = r.title; dimg = r.image; dnote = r.imageNote; if (plain(html).length < 100) res.problems.push(`"${d.originalname}" has no article text.`); }
          catch { res.problems.push(`"${d.originalname}" could not be read.`); }
        }
      }
      const title = title0 || docTitle || '';
      if (!title) res.problems.push('Blog Title is missing (03 Blog Master).');
      const keyword = prim >= 1 && prim <= kws.length ? kws[prim - 1] : '';
      const targetUrl = prim >= 1 && prim <= pages.length ? pages[prim - 1] : '';
      const plan = {
        anchorText: lTxt(6), targetUrl, nofollow: /no\s*follow/i.test(lTxt(8)), placement: lTxt(9), page2Url: '', anchor2: lTxt(16),
        outboundUrl: lTxt(10), outboundAnchor: lTxt(11), sourceUrl: lTxt(12), sourceName: lTxt(13), faq: faqs.get(no) || [],
      };
      const p2 = parseInt(lTxt(14), 10);
      if (p2 >= 1 && p2 <= pages.length) plan.page2Url = pages[p2 - 1];
      const haveDoc = dlist.length === 1 || stored;
      const rawHtml = html;
      if (haveDoc && !res.problems.length) {
        const a = assemble(html, plan);
        res.problems.push(...a.problems); res.warnings.push(...a.warnings); html = a.html;
      } else if (!haveDoc) res.warnings.push('No Word file yet: upload it with the button in this blog\'s row. Sheet details saved.');
      if (res.problems.length) { res.result = 'blocked'; out.blocked++; continue; }
      row.title = title.slice(0, 300) || null; row.keyword = keyword.slice(0, 120) || null;
      row.seoTitle = mTxt(6).slice(0, 200) || null; row.metaDescription = mTxt(7).slice(0, 400) || null;
      row.category = mTxt(14).slice(0, 120) || null; const im = await this.saveImage(customerId, no, dimg, mTxt(8) || keyword); if (im.warning) res.warnings.push(im.warning);
      row.imageUrl = im.url || row.imageUrl || mTxt(15).slice(0, 500) || null; // the picture in the Word file; the old Image URL column is only a fallback for sheets made before
      row.sheet = {
        topic: mTxt(4), slug: mTxt(8), primary: prim, secondary: mTxt(12), additional: mTxt(13), imageAlt: mTxt(16), wordTarget: parseInt(mTxt(17), 10) || null,
        aeo: mTxt(18).slice(0, 1000), excerpt: mTxt(19), anchorText: plan.anchorText, anchorType: lTxt(7), linkType: lTxt(8), placement: plan.placement,
        targetUrl, outboundUrl: plan.outboundUrl, outboundAnchor: plan.outboundAnchor, sourceUrl: plan.sourceUrl, sourceName: plan.sourceName,
        page2Url: plan.page2Url, anchor2: plan.anchor2, faq: plan.faq, docFile: dlist[0]?.originalname || (row.sheet?.docFile as string) || null,
        editorial: haveDoc ? null : (row.sheet?.editorial ?? null), docHtml: haveDoc ? rawHtml.slice(0, 400000) : null, docTitle: haveDoc ? docTitle : null, docImageAlt: dimg?.alt || (row.sheet?.docImageAlt as string) || null, uploadedAt: new Date().toISOString(),
        ...(wasLive ? { liveDirty: true, lastLive: row.sheet?.lastLive ?? null } : {}),
      };
      if (wasLive) res.warnings.push('Saved, but not on the guest site yet: sign off the internal review, then press "Update live post".');
      if (!mTxt(12)) res.warnings.push('Secondary Keyword is empty.');
      if (haveDoc && !row.imageUrl) res.warnings.push(this.noImageWarning(dnote));
      if (haveDoc) row.content = html.slice(0, 400000);
      const m = this.gp.metricsOf(row, host);
      row.metrics = m; row.seoScore = m.score;
      if (haveDoc) {
        res.score = m.score; res.words = m.words; res.result = 'saved';
        if (m.score < 70) res.warnings.push(`SEO score ${m.score} is below 70, so â€œPublish all ready postsâ€ will not send it. Fix the checks marked red in the editor, or use Publish anyway.`);
        out.saved++;
      } else { res.result = 'partial'; out.partial++; }
      row.message = null; if (row.status === 'error') row.status = 'draft';
      await this.repo.save(row);
      await this.savePlan(row, no);
      if (!wasLive) touchedDraft = true;
    }
    if (touchedDraft) await this.layers.markInProgress(customerId, p.monthIndex, layer);
    if (!out.rows.length) notes.push('No blog with a title or a Word file was found in the sheet.');
    return out;
  }
}
