import { createHash } from 'crypto';

// Google / Bing indexing status of every link the Engine knows (spec "Engine spec: Google and Bing indexing status", 2026-12-28).
//   Google: Search Console URL Inspection API -> a real indexed / not indexed verdict.
//   Bing:   GetUrlInfo -> crawl data only (HTTP status, last crawl date). It is shown as "crawled", never as "indexed".
// This file holds the pure parts (no Nest, no network) so they can be tested on their own.

// ---------- URLs ----------
export const normalizeUrl = (u: string | null | undefined): string => {
  try {
    const x = new URL(String(u ?? '').trim());
    if (x.protocol !== 'http:' && x.protocol !== 'https:') return '';
    x.hash = '';
    const out = `${x.protocol}//${x.host.toLowerCase()}${x.pathname || '/'}${x.search}`;
    return out.length > 500 ? '' : out;
  } catch { return ''; }
};
export const urlKey = (normalized: string): string => createHash('sha1').update(normalized).digest('hex');
export const originOf = (u: string): string => { try { return new URL(u).origin; } catch { return ''; } };
const hostOf = (u: string): string => { try { return new URL(u).hostname.toLowerCase(); } catch { return ''; } };

// ---------- Search Console / Bing properties ----------
export interface GoogleProperty { siteUrl: string; permissionLevel?: string }

// The site's own URL-prefix property (longest match) first, else the domain property (sc-domain:example.com).
export function pickGoogleProperty(articleUrl: string, props: GoogleProperty[]): string | null {
  const ok = props.filter((p) => p && typeof p.siteUrl === 'string' && p.permissionLevel !== 'siteUnverifiedUser');
  const host = hostOf(articleUrl); const lower = articleUrl.toLowerCase();
  if (!host) return null;
  let best: string | null = null;
  for (const p of ok) {
    if (/^https?:\/\//i.test(p.siteUrl)) {
      const pre = p.siteUrl.toLowerCase();
      if (lower.startsWith(pre) && (!best || pre.length > best.length)) best = pre;
    }
  }
  if (best) return ok.find((p) => p.siteUrl.toLowerCase() === best)!.siteUrl;
  let dom: string | null = null;
  for (const p of ok) {
    if (p.siteUrl.startsWith('sc-domain:')) {
      const d = p.siteUrl.slice('sc-domain:'.length).toLowerCase();
      if ((host === d || host.endsWith('.' + d)) && (!dom || d.length > dom.length)) dom = d;
    }
  }
  return dom ? `sc-domain:${dom}` : null;
}

// Bing wants the site as it is registered there. Longest registered prefix, else the page's own origin.
export function pickBingSite(articleUrl: string, sites: string[]): string {
  const lower = articleUrl.toLowerCase(); let best = '';
  for (const s of sites) { const pre = String(s).toLowerCase().replace(/\/?$/, '/'); if (lower.startsWith(pre) && pre.length > best.length) best = pre; }
  if (best) return sites.find((s) => String(s).toLowerCase().replace(/\/?$/, '/') === best)!;
  const o = originOf(articleUrl); return o ? o + '/' : '';
}

// ---------- Google result ----------
export interface GoogleResult {
  indexed: boolean | null; verdict: string; coverage: string; indexingState: string; robots: string; fetch: string;
  lastCrawl: Date | null; canonicalOk: boolean | null; link: string;
}
const s = (v: unknown, max: number) => (v == null ? '' : String(v)).slice(0, max);
const sameUrl = (a: string, b: string) => a.replace(/\/+$/, '').toLowerCase() === b.replace(/\/+$/, '').toLowerCase();

export function parseGoogle(body: any): GoogleResult | null {
  const r = body?.inspectionResult;
  const st = r?.indexStatusResult;
  if (!r || !st || typeof st !== 'object') return null;
  const verdict = s(st.verdict, 30);
  const t = st.lastCrawlTime ? new Date(String(st.lastCrawlTime)) : null;
  const gc = s(st.googleCanonical, 500); const uc = s(st.userCanonical, 500);
  return {
    indexed: verdict === 'PASS' ? true : (verdict === 'NEUTRAL' || verdict === 'FAIL') ? false : null,
    verdict, coverage: s(st.coverageState, 200), indexingState: s(st.indexingState, 60), robots: s(st.robotsTxtState, 40), fetch: s(st.pageFetchState, 40),
    lastCrawl: t && !isNaN(t.getTime()) ? t : null,
    canonicalOk: gc && uc ? sameUrl(gc, uc) : null,
    link: s(r.inspectionResultLink, 600),
  };
}

// ---------- Bing result ----------
export interface BingResult { crawled: boolean; lastCrawl: Date | null; http: number | null; discovery: Date | null; size: number | null }
// Bing's JSON dates look like "/Date(1766000000000)/" (sometimes with a zone); an empty date is year 1 or 0.
export function parseBingDate(v: unknown): Date | null {
  if (v == null || v === '') return null;
  const m = /\/Date\((-?\d+)(?:[+-]\d{4})?\)\//.exec(String(v));
  const d = m ? new Date(Number(m[1])) : new Date(String(v));
  return !isNaN(d.getTime()) && d.getUTCFullYear() >= 2000 ? d : null;
}
export function parseBing(body: any): BingResult {
  const d = body?.d;
  const lastCrawl = d && typeof d === 'object' ? parseBingDate(d.LastCrawledDate) : null;
  const num = (x: unknown) => { const n = Number(x); return Number.isFinite(n) ? n : null; };
  return {
    crawled: !!lastCrawl, lastCrawl,
    http: d && typeof d === 'object' ? num(d.HttpStatus) : null,
    discovery: d && typeof d === 'object' ? parseBingDate(d.DiscoveryDate) : null,
    size: d && typeof d === 'object' ? num(d.DocumentSize) : null,
  };
}

// ---------- When a URL is due (spec "Daily job") ----------
export const DAY = 24 * 60 * 60 * 1000;
// 1 = never checked, 2 = not indexed and last checked more than 7 days ago, 3 = indexed and last checked more than 30 days ago, null = not due.
export function dueRank(row: { checkedAt: Date | null; googleIndexed: boolean | null }, now = Date.now()): 1 | 2 | 3 | null {
  if (!row.checkedAt) return 1;
  const age = now - new Date(row.checkedAt).getTime();
  if (row.googleIndexed === true) return age > 30 * DAY ? 3 : null;
  return age > 7 * DAY ? 2 : null;
}

// ---------- What the reports show ----------
export interface IndexBrief {
  google: 'indexed' | 'not_indexed' | 'unknown' | 'no_property';
  googleCoverage: string; googleLastCrawl: string | null; googleLink: string; canonicalOk: boolean | null; googleError: string;
  bing: 'crawled' | 'not_crawled' | 'unknown'; bingLastCrawl: string | null; bingHttp: number | null; bingError: string;
  checkedAt: string | null;
  googleText: string; bingText: string;
}
const day = (iso: string | null) => (iso ? iso.slice(0, 10) : '');

export function googleText(g: IndexBrief['google'], coverage: string, error = ''): string {
  if (g === 'indexed') return 'Indexed';
  if (g === 'not_indexed') return coverage ? `Not indexed - ${coverage}` : 'Not indexed';
  if (g === 'no_property') return 'Not in Search Console';
  return error ? 'Check failed - will retry' : 'Not checked yet';
}
// Bing never says "indexed": its API only gives crawl data.
export function bingText(b: IndexBrief['bing'], lastCrawl: string | null, error = ''): string {
  if (b === 'crawled') return `Crawled ${day(lastCrawl)}`.trim();
  if (b === 'not_crawled') return 'Not crawled yet';
  if (error && /^(no_site|Site not available)/.test(error)) return 'Not set up in Bing';
  return error ? 'Not available' : 'Not checked yet';
}

export interface IndexRowLike {
  googleIndexed: boolean | null; googleVerdict: string; googleCoverage: string; googleLastCrawl: Date | null; googleLink: string; googleCanonicalOk: boolean | null; googleError: string;
  bingCrawled: boolean | null; bingLastCrawl: Date | null; bingHttp: number | null; bingError: string; checkedAt: Date | null;
}
export function briefOf(r: IndexRowLike): IndexBrief {
  const google: IndexBrief['google'] = r.googleError === 'no_property' ? 'no_property' : r.googleIndexed === true ? 'indexed' : r.googleIndexed === false ? 'not_indexed' : 'unknown';
  const bing: IndexBrief['bing'] = r.bingCrawled === true ? 'crawled' : r.bingCrawled === false ? 'not_crawled' : 'unknown';
  const gl = r.googleLastCrawl ? new Date(r.googleLastCrawl).toISOString() : null;
  const bl = r.bingLastCrawl ? new Date(r.bingLastCrawl).toISOString() : null;
  const gErr = r.googleError === 'no_property' ? '' : r.googleError;
  return {
    google, googleCoverage: r.googleCoverage, googleLastCrawl: gl, googleLink: r.googleLink, canonicalOk: r.googleCanonicalOk, googleError: gErr,
    bing, bingLastCrawl: bl, bingHttp: r.bingHttp, bingError: r.bingError,
    checkedAt: r.checkedAt ? new Date(r.checkedAt).toISOString() : null,
    googleText: googleText(google, r.googleCoverage, gErr), bingText: bingText(bing, bl, r.bingError),
  };
}
// A link nobody has checked yet shows as "Not checked yet" in every report.
export const NOT_CHECKED: IndexBrief = {
  google: 'unknown', googleCoverage: '', googleLastCrawl: null, googleLink: '', canonicalOk: null, googleError: '',
  bing: 'unknown', bingLastCrawl: null, bingHttp: null, bingError: '', checkedAt: null, googleText: 'Not checked yet', bingText: 'Not checked yet',
};

// Two table cells (Google, Bing) for the HTML reports. Colors stay in the Engine's palette: green = good, brass = waiting, red = problem.
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const INDEX_HEAD_HTML = '<th>Google</th><th>Bing</th>';
export function indexCellsHtml(b: IndexBrief | null | undefined): string {
  const x = b || NOT_CHECKED;
  const gc = x.google === 'indexed' ? '#1a7f37' : x.google === 'not_indexed' ? '#b42318' : '#8a6d1d';
  const bc = x.bing === 'crawled' ? '#1a7f37' : x.bing === 'not_crawled' ? '#8a6d1d' : '#667085';
  const g = x.googleLink && x.google !== 'unknown' ? `<a href="${esc(x.googleLink)}" target="_blank" rel="noopener" style="color:${gc}">${esc(x.googleText)}</a>` : esc(x.googleText);
  return `<td><b style="color:${gc}">${g}</b></td><td><span style="color:${bc}">${esc(x.bingText)}</span></td>`;
}
export const INDEX_CSV_HEAD = ['google_indexing', 'google_last_crawl', 'bing_crawl', 'bing_last_crawl'];
export const indexCsvCells = (b: IndexBrief | null | undefined): string[] => { const x = b || NOT_CHECKED; return [x.googleText, day(x.googleLastCrawl), x.bingText, day(x.bingLastCrawl)]; };

// ---------- Per-domain summary (added 2026-12-29) ----------
// The 150 network "sites" are hosts (example.com, app.example.com, site.example.com ...) of about 50 domains. Google's Search Console
// property is normally the whole domain, and the sitemaps are submitted per host, so the clearest view is one line per domain.
const TWO_PART_SUFFIX = new Set(['co.in', 'net.in', 'org.in', 'co.uk', 'org.uk', 'com.au', 'co.nz', 'co.za', 'com.br']);
export function domainOf(host: string): string {
  const h = String(host || '').toLowerCase().replace(/^sc-domain:/, '').replace(/^https?:\/\//, '').split('/')[0].split(':')[0].replace(/\.$/, '');
  const p = h.split('.').filter(Boolean);
  if (p.length <= 2) return p.join('.');
  return TWO_PART_SUFFIX.has(p.slice(-2).join('.')) ? p.slice(-3).join('.') : p.slice(-2).join('.');
}
export interface HostAgg { site: string; urls: number; indexed: number; notIndexed: number; unknown: number; noProperty: number; bingCrawled: number; bingNotSet: number; unchecked: number }
export interface SitemapRowLike { property: string; sitemap: string; lastDownloaded: string; problem: string }
export type SitemapKind = 'ok' | 'waiting' | 'issue';
export const sitemapKind = (r: { problem: string }): SitemapKind => (!r.problem ? 'ok' : r.problem === 'not read by Google yet' || r.problem === 'pending' ? 'waiting' : 'issue');
export interface DomainSitemaps { mode: 'submit' | 'status'; total: number; read: number; waiting: number; issues: number }
export interface DomainBrief {
  domain: string; hosts: number; urls: number; indexed: number; notIndexed: number; noProperty: number; bingCrawled: number; bingNotSet: number; unchecked: number;
  sitemaps: DomainSitemaps | null; status: string;
}
export function domainStatus(d: Omit<DomainBrief, 'status'>): string {
  if (d.urls && d.noProperty === d.urls) return 'Not in Search Console';
  if (d.sitemaps && d.sitemaps.issues) return 'Sitemap issue';
  if (d.noProperty) return 'Some links not in Search Console';
  if (d.unchecked && d.unchecked === d.urls) return 'Not checked yet';
  if (d.sitemaps && d.sitemaps.mode === 'status' && d.sitemaps.total && d.sitemaps.read === 0) return 'Waiting: Google has not read the sitemaps';
  const checkable = d.urls - d.noProperty;
  if (d.indexed === 0) return 'Waiting for Google to index';
  return d.indexed < checkable ? 'Partly indexed' : 'Indexed';
}
const STATUS_RANK: Record<string, number> = { 'Not in Search Console': 0, 'Sitemap issue': 1, 'Some links not in Search Console': 2, 'Waiting: Google has not read the sitemaps': 3, 'Not checked yet': 4, 'Waiting for Google to index': 5, 'Partly indexed': 6, Indexed: 7 };
export function buildDomains(hosts: HostAgg[], sitemapRows: SitemapRowLike[] = [], mode: 'submit' | 'status' | '' = ''): DomainBrief[] {
  const by = new Map<string, Omit<DomainBrief, 'status'>>();
  const get = (d: string) => { let o = by.get(d); if (!o) { o = { domain: d, hosts: 0, urls: 0, indexed: 0, notIndexed: 0, noProperty: 0, bingCrawled: 0, bingNotSet: 0, unchecked: 0, sitemaps: null }; by.set(d, o); } return o; };
  for (const h of hosts) {
    const o = get(domainOf(h.site)); o.hosts++; o.urls += h.urls; o.indexed += h.indexed; o.notIndexed += h.notIndexed; o.noProperty += h.noProperty;
    o.bingCrawled += h.bingCrawled; o.bingNotSet += h.bingNotSet; o.unchecked += h.unchecked;
  }
  if (mode && sitemapRows.length) {
    for (const r of sitemapRows) {
      let host = '';
      if (/^https?:\/\//i.test(r.sitemap)) { try { host = new URL(r.sitemap).hostname; } catch { host = ''; } }
      const o = get(domainOf(host || r.property));
      const s = o.sitemaps || (o.sitemaps = { mode, total: 0, read: 0, waiting: 0, issues: 0 });
      s.total++; if (r.lastDownloaded) s.read++;
      const k = sitemapKind(r); if (k === 'waiting') s.waiting++; else if (k === 'issue') s.issues++;
    }
  }
  return [...by.values()].filter((d) => d.domain).map((d) => ({ ...d, status: domainStatus(d) }))
    .sort((a, b) => (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9) || a.domain.localeCompare(b.domain));
}
