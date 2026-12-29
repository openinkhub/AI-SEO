// DA / PA / SS of the publishing sites: PURE helpers (no Nest / DB imports, unit-testable).
//
// DA = domain authority, PA = page authority, SS = spam score (the Admin's bulk DA/PA tool; -1 = "no data"), TB / QB = total / quality backlinks.
// The numbers belong to a main domain. The app. / site. / web. / blog. sites of the same family use their main domain's numbers until a sheet lists them on their own.

export interface MetricRow { host: string; da: number | null; pa: number | null; ss: number | null; tb: string | null; qb: string | null; month: string | null }
export interface SiteMetric { da: number | null; pa: number | null; ss: number | null; tb: string | null; qb: string | null; month: string | null; own: boolean; via: string | null }

export const SUBDOMAINS = ['app', 'site', 'web', 'blog'];

// "https://www.App.Example.com/path?x" -> "app.example.com"
export function hostOf(u: string): string {
  return String(u ?? '').trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').replace(/[/?#].*$/, '').replace(/:\d+$/, '');
}
// The main domain of a family: app. / site. / web. / blog. in front of a name that has at least two more labels.
export function rootOf(host: string): string {
  const p = hostOf(host).split('.');
  return p.length >= 3 && SUBDOMAINS.includes(p[0]) ? p.slice(1).join('.') : p.join('.');
}

export function lookup(map: Map<string, MetricRow>, site: string): SiteMetric | null {
  const h = hostOf(site); const r = rootOf(h);
  const own = map.get(h); const row = own || (r !== h ? map.get(r) : undefined);
  if (!row) return null;
  return { da: row.da, pa: row.pa, ss: row.ss, tb: row.tb, qb: row.qb, month: row.month, own: !!own, via: own ? null : r };
}

export const show = (n: number | null | undefined): string => (n === null || n === undefined || Number.isNaN(n) ? '-' : String(n));
// The three columns as the customer / admin sees them.
export const metricCells = (m: SiteMetric | null): { da: string; pa: string; ss: string } => ({ da: show(m?.da), pa: show(m?.pa), ss: show(m?.ss) });
export const metricTitle = (m: SiteMetric | null): string => (m ? (m.via ? `Numbers of the main domain ${m.via}` : 'Numbers of this site') + (m.month ? ` (${m.month})` : '') : 'Not measured yet');

// "2026-12" for a date (business timezone India unless APP_TIMEZONE says otherwise).
export const monthKey = (now = new Date(), tz = process.env.APP_TIMEZONE || 'Asia/Kolkata'): string => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(now).slice(0, 7);
// Months between two YYYY-MM keys (b - a).
export function monthsBetween(a: string, b: string): number {
  const f = (k: string) => { const [y, m] = k.split('-').map(Number); return y * 12 + (m - 1); };
  return f(b) - f(a);
}

// ---- the monthly sheet (Bulk_DA_PA_*_sites.xlsx: No., URLs, DA, PA, SS, TB, QB) ----
export interface SheetResult { rows: Omit<MetricRow, 'month'>[]; skipped: string[] }
const num = (v: unknown): number | null => { const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/,/g, '').trim()); return Number.isFinite(n) && String(v ?? '').trim() !== '' ? n : null; };
const text = (v: unknown): string | null => { const s = String(v ?? '').trim(); return s ? s : null; };

// Takes the sheet as rows of cells (first row with "URL" and "DA" in it is the header). SS blank or -1 = 0.
export function parseMetricRows(cells: unknown[][]): SheetResult {
  const out: SheetResult = { rows: [], skipped: [] };
  const lower = (v: unknown) => String(v ?? '').trim().toLowerCase();
  const hi = cells.findIndex((r) => r.some((c) => /^urls?$|^sites?$|^domains?$/.test(lower(c))) && r.some((c) => lower(c) === 'da'));
  if (hi < 0) { out.skipped.push('No header row found: the sheet needs the columns URLs, DA, PA, SS (TB and QB are optional).'); return out; }
  const col = (re: RegExp) => cells[hi].findIndex((c) => re.test(lower(c)));
  const cu = col(/^urls?$|^sites?$|^domains?$/); const cd = col(/^da$/); const cp = col(/^pa$/); const cs = col(/^ss$/); const ct = col(/^tb$/); const cq = col(/^qb$/);
  if (cp < 0 || cs < 0) out.skipped.push('The columns PA and SS are expected next to DA.');
  const seen = new Set<string>();
  for (let i = hi + 1; i < cells.length; i++) {
    const r = cells[i]; const raw = text(r[cu]); if (!raw) continue;
    const host = hostOf(raw);
    if (!/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/.test(host)) { out.skipped.push(`row ${i + 1}: "${raw}" is not a web address`); continue; }
    if (seen.has(host)) { out.skipped.push(`row ${i + 1}: ${host} is listed twice (the first one is used)`); continue; }
    const da = num(r[cd]); const pa = cp >= 0 ? num(r[cp]) : null;
    if (da === null || da < 0 || da > 100 || (pa !== null && (pa < 0 || pa > 100))) { out.skipped.push(`row ${i + 1}: ${host} has no valid DA / PA (0-100)`); continue; }
    const ssRaw = cs >= 0 ? num(r[cs]) : null; const ss = ssRaw === null || ssRaw < 0 ? 0 : ssRaw; // a blank SS (or Moz's -1 = no data) is 0 by the Admin's rule
    seen.add(host);
    out.rows.push({ host, da, pa, ss, tb: ct >= 0 ? text(r[ct]) : null, qb: cq >= 0 ? text(r[cq]) : null });
  }
  return out;
}
