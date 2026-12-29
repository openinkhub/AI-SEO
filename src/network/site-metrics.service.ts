import { BadRequestException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as ExcelJS from 'exceljs';
import { SiteMetricRow } from './site-metric.entity';
import { SITE_METRICS_MONTH, SITE_METRICS_SEED } from './site-metrics-data';
import { MetricRow, SiteMetric, hostOf, lookup, metricCells, monthKey, monthsBetween, parseMetricRows, rootOf, show } from './site-metrics';
import { MasterSite, buildMaster } from './site-master';

// A blank spam score is 0 by the Admin's rule (for any site that has a measured DA).
const ssOf = (da: number | null, ss: number | null): number | null => (ss === null || ss === undefined ? (da === null || da === undefined ? null : 0) : ss);
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const runs = (ls: number[]): string => {
  const out: string[] = []; let i = 0;
  while (i < ls.length) { let j = i; while (j + 1 < ls.length && ls[j + 1] === ls[j] + 1) j++; out.push(j > i + 1 ? `${ls[i]}-${ls[j]}` : ls.slice(i, j + 1).join(', ')); i = j + 1; }
  return out.join(', ');
};

// DA / PA / SS of every publishing site. The numbers live in memory (loaded at start and after each monthly import), so the Layer tables can read them without a query.
@Injectable()
export class SiteMetricsService implements OnModuleInit {
  private readonly log = new Logger('SiteMetrics');
  private map = new Map<string, MetricRow>();

  constructor(@InjectRepository(SiteMetricRow) private readonly repo: Repository<SiteMetricRow>) {
    for (const s of SITE_METRICS_SEED) this.map.set(s.host, { host: s.host, da: s.da, pa: s.pa, ss: ssOf(s.da, s.ss), tb: s.tb, qb: s.qb, month: SITE_METRICS_MONTH });
  }

  async onModuleInit() {
    try {
      // First start: the Admin's sheets of 2026-12-23. A host that already has a row (a later monthly sheet) is never overwritten.
      const have = new Set((await this.repo.find({ select: ['host'] })).map((r) => r.host));
      const add = SITE_METRICS_SEED.filter((s) => !have.has(s.host)).map((s) => this.repo.create({ host: s.host, da: s.da, pa: s.pa, ss: s.ss, tb: s.tb, qb: s.qb, month: SITE_METRICS_MONTH, source: 'seed' }));
      if (add.length) await this.repo.save(add);
      await this.load();
    } catch (e) { this.log.warn(`Site metrics are served from the built-in sheets only: ${(e as Error).message}`); }
  }

  private async load() {
    const rows = await this.repo.find();
    const m = new Map<string, MetricRow>();
    for (const s of SITE_METRICS_SEED) m.set(s.host, { host: s.host, da: s.da, pa: s.pa, ss: ssOf(s.da, s.ss), tb: s.tb, qb: s.qb, month: SITE_METRICS_MONTH });
    for (const r of rows) m.set(r.host, { host: r.host, da: r.da, pa: r.pa, ss: ssOf(r.da, r.ss), tb: r.tb, qb: r.qb, month: r.month });
    this.map = m;
  }

  of(site: string | null | undefined): SiteMetric | null { return site ? lookup(this.map, site) : null; }
  // { da, pa, ss } as text ("-" where unknown) for the HTML tables and exports.
  cells(site: string | null | undefined) { return metricCells(this.of(site)); }
  // The three numbers for the JSON the Engine / customer panel shows.
  brief(site: string | null | undefined) { const m = this.of(site); return { da: m?.da ?? null, pa: m?.pa ?? null, ss: m?.ss ?? null, metricsMonth: m?.month ?? null, metricsFrom: m?.via ?? null }; }

  // ---- Master sheet ----
  master() {
    const now = monthKey();
    const sites = buildMaster();
    const items = sites.map((s, i) => {
      const m = this.of(s.host);
      return {
        no: i + 1, host: s.host, url: s.url, name: s.name, root: s.root, kind: s.kind, network: s.network,
        layers: s.layers, layersText: runs(s.layers), use: s.use,
        da: m?.da ?? null, pa: m?.pa ?? null, ss: m?.ss ?? null, tb: m?.tb ?? null, qb: m?.qb ?? null, month: m?.month ?? null, via: m?.via ?? null,
        stale: !m?.month || monthsBetween(m.month, now) >= 1,
      };
    });
    const dated = items.map((x) => x.month).filter((x): x is string => !!x).sort();
    const last = dated.length ? dated[dated.length - 1] : null;
    return {
      month: now, lastUpdate: last, due: !last || monthsBetween(last, now) >= 1,
      summary: { sites: items.length, network: items.filter((x) => x.network).length, measured: items.filter((x) => x.da !== null).length, missing: items.filter((x) => x.da === null).length, stale: items.filter((x) => x.stale && x.da !== null).length },
      items,
    };
  }

  async masterXlsx(): Promise<{ buffer: Buffer; filename: string }> {
    const v = this.master();
    const wb = new ExcelJS.Workbook(); wb.creator = 'Openink Hub';
    const ws = wb.addWorksheet('Master sites', { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = [
      { header: 'No.', key: 'no', width: 6 }, { header: 'URLs', key: 'host', width: 34 }, { header: 'Main domain', key: 'root', width: 26 }, { header: 'Type', key: 'kind', width: 16 },
      { header: 'DA', key: 'da', width: 7 }, { header: 'PA', key: 'pa', width: 7 }, { header: 'SS', key: 'ss', width: 7 }, { header: 'TB', key: 'tb', width: 9 }, { header: 'QB', key: 'qb', width: 9 },
      { header: 'Numbers of', key: 'src', width: 24 }, { header: 'Month', key: 'month', width: 10 }, { header: 'Layers', key: 'layers', width: 22 }, { header: 'Used for', key: 'use', width: 70 },
    ];
    for (const x of v.items) ws.addRow({ no: x.no, host: x.host, root: x.root, kind: x.kind, da: x.da, pa: x.pa, ss: x.ss === null ? '-' : x.ss, tb: x.tb ?? '', qb: x.qb ?? '', src: x.da === null ? 'not measured' : x.via ? `main domain ${x.via}` : 'this site', month: x.month ?? '', layers: x.layersText, use: x.use.join(' | ') });
    const head = ws.getRow(1); head.font = { bold: true, color: { argb: 'FFFFFFFF' } }; head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF12264A' } };
    ws.autoFilter = { from: 'A1', to: 'M1' };
    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    return { buffer, filename: `Master-sites_${v.month}.xlsx` };
  }

  // ---- Monthly update: the Admin uploads the same kind of sheet (No., URLs, DA, PA, SS, TB, QB) ----
  async importSheet(files: { originalname: string; buffer: Buffer }[], month?: string) {
    const f = files.find((x) => /\.xlsx$/i.test(x.originalname));
    if (!f) throw new BadRequestException('Choose the Excel sheet (.xlsx) with the columns URLs, DA, PA, SS.');
    const m = (month || monthKey()).trim();
    if (!MONTH_RE.test(m)) throw new BadRequestException('The month must look like 2026-12.');
    if (monthsBetween(monthKey(), m) > 0) throw new BadRequestException('The month cannot be in the future.');
    if (!(f.buffer.length > 4 && f.buffer[0] === 0x50 && f.buffer[1] === 0x4b)) throw new BadRequestException('The sheet is not a valid Excel (.xlsx) file.');
    const wb = new ExcelJS.Workbook();
    try { await wb.xlsx.load(f.buffer as any); } catch { throw new BadRequestException('The sheet could not be read. Save it again as .xlsx from Excel and retry.'); }
    const ws = wb.worksheets[0];
    if (!ws) throw new BadRequestException('The sheet has no tab.');
    const cells: unknown[][] = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const r: unknown[] = [];
      row.eachCell({ includeEmpty: true }, (c, n) => { const v = c.value as any; r[n - 1] = v && typeof v === 'object' ? (v.result ?? v.text ?? (Array.isArray(v.richText) ? v.richText.map((t: any) => t.text).join('') : '')) : v; });
      cells.push(r);
    });
    const parsed = parseMetricRows(cells);
    if (!parsed.rows.length) throw new BadRequestException(parsed.skipped[0] || 'No site rows were found in the sheet.');
    const existing = new Map((await this.repo.find()).map((r) => [r.host, r]));
    const before = new Set(existing.keys());
    // A sheet of an earlier month never replaces newer numbers.
    const older = parsed.rows.filter((r) => (existing.get(r.host)?.month || '') > m);
    for (const r of older) parsed.skipped.push(`${r.host}: numbers of ${existing.get(r.host)!.month} are newer than ${m}, kept`);
    parsed.rows = parsed.rows.filter((r) => !older.includes(r));
    if (!parsed.rows.length) throw new BadRequestException('Every site in this sheet already has numbers of a later month.');
    const rows = parsed.rows.map((r) => this.repo.create({ host: r.host, da: r.da, pa: r.pa, ss: r.ss, tb: r.tb, qb: r.qb, month: m, source: 'sheet' }));
    for (let i = 0; i < rows.length; i += 100) await this.repo.save(rows.slice(i, i + 100));
    await this.load();
    const known = new Set(buildMaster().flatMap((s) => [s.host, s.root]));
    const unknown = parsed.rows.map((r) => r.host).filter((h) => !known.has(h) && !known.has(rootOf(h)));
    const left = this.master().items.filter((x) => x.month !== m).length;
    return {
      month: m, rows: parsed.rows.length, added: parsed.rows.filter((r) => !before.has(r.host)).length, updated: parsed.rows.filter((r) => before.has(r.host)).length,
      skipped: parsed.skipped.slice(0, 20), notInMaster: unknown.slice(0, 20), sitesNotInThisSheet: left,
    };
  }
}
