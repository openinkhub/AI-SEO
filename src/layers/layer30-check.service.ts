import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Customer } from '../customers/customer.entity';
import { GlobalApisService } from '../customer-apis/global-apis.service';
import { NetworkResult } from '../network/network-result.entity';
import { analysePage, PageRecord } from '../audits/sources/page-analysis';
import { fetchPage, hostOf, parseRobots, pool, robotsAllows } from '../audits/sources/crawl-http';
import { Layer30Check } from './layer30-check.entity';

export interface CheckItem { group: 'dofollow' | 'indexing' | 'seo' | 'aeo' | 'geo'; id: string; label: string; ok: boolean | null; detail: string }
export const GROUPS: Array<{ key: CheckItem['group']; label: string }> = [
  { key: 'dofollow', label: 'Dofollow' }, { key: 'indexing', label: 'Indexing' }, { key: 'seo', label: 'SEO' }, { key: 'aeo', label: 'AEO' }, { key: 'geo', label: 'GEO' },
];
interface Job { total: number; done: number; startedAt: number; finishedAt?: number; kind: 'page' | 'google'; error?: string }

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const item = (group: CheckItem['group'], id: string, label: string, ok: boolean | null, detail = ''): CheckItem => ({ group, id, label, ok, detail });

// The anchor tags that point at the customer's website, and whether each one is followed.
export function linksToHost(html: string, base: string, host: string): Array<{ href: string; rel: string }> {
  const out: Array<{ href: string; rel: string }> = [];
  for (const m of html.matchAll(/<a\b([^>]*)>/gi)) {
    const href = m[1].match(/href\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!href) continue;
    let u: URL;
    try { u = new URL(href, base); } catch { continue; }
    if (hostOf(u.toString()) !== host) continue;
    out.push({ href: u.toString(), rel: (m[1].match(/rel\s*=\s*["']([^"']*)["']/i)?.[1] || '').toLowerCase() });
  }
  return out;
}

// Pure: every check for one fetched page. Never throws.
export function checkPage(a: { url: string; status: number; finalUrl: string; headers: Record<string, string>; html: string; rec: PageRecord | null; customerHost: string; companyName: string; inSitemap: boolean | null; robotsOk: boolean | null }): CheckItem[] {
  const c: CheckItem[] = [];
  const { rec, html } = a;
  const x = (a.headers['x-robots-tag'] || '').toLowerCase();
  const ok200 = a.status === 200;
  // ---- Dofollow
  const ls = a.customerHost ? linksToHost(html, a.finalUrl, a.customerHost) : [];
  const followed = ls.filter((l) => !/\b(nofollow|sponsored|ugc)\b/.test(l.rel));
  c.push(item('dofollow', 'link', 'Page links to the customer’s website', a.customerHost ? ls.length > 0 : null, a.customerHost ? (ls.length ? `${ls.length} link(s) to ${a.customerHost}` : `no link to ${a.customerHost} found on the page`) : 'the customer has no website saved'));
  c.push(item('dofollow', 'follow', 'The link is dofollow (no nofollow / sponsored / ugc)', ls.length ? followed.length > 0 : null, ls.length ? (followed.length ? `${followed.length} followed link(s)` : 'every link to the customer carries ' + (ls[0].rel || 'a restricting rel')) : 'no link to check'));
  c.push(item('dofollow', 'pagefollow', 'Page itself is not set to nofollow', ok200 ? !(rec?.nofollowMeta) && !/nofollow/.test(x) : null, rec?.nofollowMeta ? 'meta robots has nofollow' : /nofollow/.test(x) ? 'X-Robots-Tag has nofollow' : ''));
  // ---- Indexing
  c.push(item('indexing', 'open', 'Page opens (HTTP 200)', ok200, `HTTP ${a.status || 'no answer'}${a.finalUrl && a.finalUrl !== a.url ? ' after redirect' : ''}`));
  c.push(item('indexing', 'noindex', 'No noindex (meta robots / X-Robots-Tag)', ok200 ? !(rec?.noindex) && !/noindex|none/.test(x) : null, rec?.noindex ? 'meta robots has noindex' : /noindex/.test(x) ? 'X-Robots-Tag has noindex' : ''));
  c.push(item('indexing', 'robots', 'robots.txt allows Googlebot', a.robotsOk, a.robotsOk === false ? 'blocked by robots.txt' : a.robotsOk === null ? 'robots.txt not readable' : ''));
  c.push(item('indexing', 'canonical', 'Canonical is this page (or none)', ok200 ? !(rec?.canonicalOther) : null, rec?.canonicalOther ? `canonical points to ${rec.canonical}` : ''));
  c.push(item('indexing', 'sitemap', 'Listed in the site’s sitemap', a.inSitemap, a.inSitemap === null ? 'no sitemap found' : a.inSitemap ? '' : 'not found in the sitemap'));
  // ---- SEO
  if (rec) {
    const co = norm(a.companyName);
    c.push(item('seo', 'title', 'Title 30-65 characters', rec.titleLength >= 30 && rec.titleLength <= 65, `${rec.titleLength} characters`));
    c.push(item('seo', 'meta', 'Meta description 70-160 characters', rec.metaLength >= 70 && rec.metaLength <= 160, `${rec.metaLength} characters`));
    c.push(item('seo', 'h1', 'Exactly one H1', rec.h1Count === 1, `${rec.h1Count} H1`));
    c.push(item('seo', 'name', 'Business name in the title or H1', !!co && (norm(rec.title || '').includes(co) || rec.h1.some((h) => norm(h).includes(co))), ''));
    c.push(item('seo', 'words', 'At least 150 words of text', rec.words >= 150, `${rec.words} words`));
    c.push(item('seo', 'alt', 'Images have alt text', rec.images === 0 ? null : rec.imagesMissingAlt === 0, rec.images ? `${rec.imagesMissingAlt} of ${rec.images} without alt` : 'no images'));
    c.push(item('seo', 'og', 'Open Graph title, description and image', rec.openGraph.title && rec.openGraph.description && rec.openGraph.image, ''));
    c.push(item('seo', 'https', 'Served over HTTPS', a.finalUrl.startsWith('https://'), ''));
    // ---- AEO
    c.push(item('aeo', 'faq', 'FAQ schema or question headings', rec.ai.faqSchema || rec.ai.questionHeadings > 0, rec.ai.faqSchema ? 'FAQPage schema' : `${rec.ai.questionHeadings} question heading(s)`));
    c.push(item('aeo', 'answer', 'Short direct answer near the top (25-80 words)', rec.ai.answerFirst, ''));
    c.push(item('aeo', 'structure', 'Lists or tables an AI can quote', rec.ai.lists + rec.ai.tables > 0, `${rec.ai.lists} list(s), ${rec.ai.tables} table(s)`));
    c.push(item('aeo', 'facts', 'Specific facts (numbers, units, prices)', rec.ai.stats > 0, `${rec.ai.stats} found`));
    // ---- GEO
    const org = rec.schemaTypes.some((t) => /^(Organization|LocalBusiness|Corporation|ProfessionalService|Store|Person)$/i.test(t) || /Business$/i.test(t));
    c.push(item('geo', 'schema', 'Organization / LocalBusiness / Person schema', org, rec.schemaTypes.length ? rec.schemaTypes.slice(0, 5).join(', ') : 'no schema found'));
    c.push(item('geo', 'sameas', 'sameAs links to other profiles', rec.orgSameAs, ''));
    c.push(item('geo', 'entity', 'Business name appears in the text', !!co && norm(html.replace(/<[^>]+>/g, ' ')).includes(co), ''));
    c.push(item('geo', 'contact', 'Address or phone shown', rec.local.address || rec.local.phone, ''));
    c.push(item('geo', 'eeat', 'Author / date / source signals (2 of 4)', rec.ai.eeat >= 2, `${rec.ai.eeat} of 4`));
  } else {
    for (const [g, id, label] of [['seo', 'title', 'Title 30-65 characters'], ['seo', 'meta', 'Meta description 70-160 characters'], ['seo', 'h1', 'Exactly one H1'], ['aeo', 'faq', 'FAQ schema or question headings'], ['geo', 'schema', 'Organization / LocalBusiness / Person schema']] as const) c.push(item(g, id, label, null, 'page could not be read'));
  }
  return c;
}

@Injectable()
export class Layer30CheckService {
  private readonly log = new Logger('Layer30Check');
  private readonly jobs = new Map<string, Job>();
  constructor(
    @InjectRepository(Layer30Check) private readonly repo: Repository<Layer30Check>,
    @InjectRepository(NetworkResult) private readonly results: Repository<NetworkResult>,
    @InjectRepository(Customer) private readonly customers: Repository<Customer>,
    private readonly globalApis: GlobalApisService,
  ) {}

  job(customerId: string) { return this.jobs.get(customerId) || null; }

  async reports(customerId: string): Promise<Map<string, Layer30Check>> {
    return new Map((await this.repo.find({ where: { customerId } })).map((r) => [r.site, r]));
  }

  // Starts the live-page checks for every Business Profile link in the background.
  async start(customerId: string) {
    const running = this.jobs.get(customerId);
    if (running && !running.finishedAt) throw new BadRequestException('A check is already running for this customer.');
    const cust = await this.customers.findOne({ where: { id: customerId } });
    if (!cust) throw new BadRequestException('Unknown customer.');
    const rows = (await this.results.find({ where: { customerId, kind: 'profile' } })).filter((r) => r.url && ['created', 'exists', 'ok'].includes(r.status));
    if (!rows.length) throw new BadRequestException('No Business Profile link yet. Run step 3 (Business Profile) in Profile › Account first.');
    const job: Job = { total: rows.length, done: 0, startedAt: Date.now(), kind: 'page' };
    this.jobs.set(customerId, job);
    void this.runPages(cust, rows, job).catch((e) => { job.error = String(e?.message || e); job.finishedAt = Date.now(); this.log.error(job.error); });
    return { started: true, links: rows.length };
  }

  private async runPages(cust: Customer, rows: NetworkResult[], job: Job) {
    const customerHost = hostOf(cust.website ? (/^https?:/i.test(cust.website) ? cust.website : 'https://' + cust.website) : '');
    const perHost = new Map<string, Promise<{ robots: ReturnType<typeof parseRobots> | null; sitemap: Set<string> | null }>>();
    const hostInfo = (u: string) => {
      const origin = new URL(u).origin;
      if (!perHost.has(origin)) perHost.set(origin, (async () => {
        const rb = await fetchPage(origin + '/robots.txt', { timeout: 10000 });
        const robots = rb && rb.status === 200 ? parseRobots(rb.text) : null;
        const list = [...(rb && rb.status === 200 ? Array.from(rb.text.matchAll(/^\s*sitemap:\s*(\S+)/gim)).map((m) => m[1]) : []), origin + '/sitemap.xml', origin + '/wp-sitemap.xml'];
        const locs = new Set<string>(); let found = false;
        for (const sm of list.slice(0, 4)) {
          const r = await fetchPage(sm, { timeout: 12000 });
          if (!r || r.status !== 200 || !/<(urlset|sitemapindex)/i.test(r.text)) continue;
          found = true;
          const subs = Array.from(r.text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)).map((m) => m[1]);
          if (/<sitemapindex/i.test(r.text)) {
            for (const s of subs.filter((x) => /post|page|profile|author|business/i.test(x)).slice(0, 6)) {
              const rr = await fetchPage(s, { timeout: 12000 });
              if (rr && rr.status === 200) Array.from(rr.text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)).forEach((m) => locs.add(m[1].replace(/\/+$/, '')));
            }
          } else subs.forEach((s) => locs.add(s.replace(/\/+$/, '')));
          if (locs.size) break;
        }
        return { robots, sitemap: found ? locs : null };
      })());
      return perHost.get(origin)!;
    };
    await pool(rows, 5, async (r) => {
      let report: CheckItem[] = []; let status = 0; let msg: string | null = null;
      try {
        const res = await fetchPage(r.url!, { timeout: 20000 });
        if (!res) { msg = 'The page could not be reached.'; report = checkPage({ url: r.url!, status: 0, finalUrl: r.url!, headers: {}, html: '', rec: null, customerHost, companyName: cust.companyName, inSitemap: null, robotsOk: null }); }
        else {
          status = res.status;
          const rec = res.status === 200 ? analysePage({ url: r.url!, finalUrl: res.url, status: res.status, hops: res.hops.length, ms: res.ms, bytes: res.bytes, depth: 0, headers: res.headers, html: res.text }) : null;
          const hi = await hostInfo(res.url).catch(() => ({ robots: null, sitemap: null }));
          const path = new URL(res.url).pathname + new URL(res.url).search;
          const robotsOk = hi.robots ? robotsAllows(hi.robots, 'googlebot', path) : null;
          const inSitemap = hi.sitemap ? hi.sitemap.has(res.url.replace(/\/+$/, '')) || hi.sitemap.has(r.url!.replace(/\/+$/, '')) : null;
          report = checkPage({ url: r.url!, status: res.status, finalUrl: res.url, headers: res.headers, html: res.text, rec, customerHost, companyName: cust.companyName, inSitemap, robotsOk });
        }
      } catch (e: any) { msg = String(e?.message || e).slice(0, 280); }
      const known = report.filter((i) => i.ok !== null);
      const prev = await this.repo.findOne({ where: { customerId: cust.id, site: r.site } });
      const row = prev || this.repo.create({ customerId: cust.id, site: r.site });
      row.url = r.url; row.httpStatus = status; row.report = JSON.stringify(report); row.passed = known.filter((i) => i.ok).length; row.total = known.length; row.message = msg;
      if (prev && prev.url !== r.url) { row.googleIndexed = null; row.googleCheckedAt = null; }
      await this.repo.save(row);
      job.done++;
    });
    job.finishedAt = Date.now();
  }

  // Confirms in Google (SerpApi search for the exact address) for the links chosen; one search each, so it is started on request only.
  async startGoogle(customerId: string, limit?: number) {
    const running = this.jobs.get(customerId);
    if (running && !running.finishedAt) throw new BadRequestException('A check is already running for this customer.');
    const keys = await this.globalApis.getKeys();
    const apiKey = keys['serpapi']?.apiKey;
    if (!apiKey) throw new BadRequestException('SerpApi has no key yet. Add and enable SerpApi in Global API Settings.');
    const rows = (await this.results.find({ where: { customerId, kind: 'profile' } })).filter((r) => r.url && ['created', 'exists', 'ok'].includes(r.status));
    if (!rows.length) throw new BadRequestException('No Business Profile link yet.');
    const have = await this.reports(customerId);
    const todo = rows.filter((r) => { const h = have.get(r.site); return !h || h.googleIndexed === null; }).slice(0, Math.max(1, Math.min(limit || 150, 150)));
    if (!todo.length) throw new BadRequestException('Every link already has a Google answer. Run the page checks again to ask again.');
    const job: Job = { total: todo.length, done: 0, startedAt: Date.now(), kind: 'google' };
    this.jobs.set(customerId, job);
    void (async () => {
      await pool(todo, 2, async (r) => {
        let indexed: boolean | null = null; let msg: string | null = null;
        try {
          const q = new URLSearchParams({ engine: 'google', q: 'site:' + r.url!.replace(/^https?:\/\//, '').replace(/\/+$/, ''), num: '3', hl: 'en', gl: (process.env.SERP_GL || 'in').toLowerCase(), api_key: apiKey });
          const res = await fetch(`https://serpapi.com/search.json?${q}`, { signal: AbortSignal.timeout(45000) });
          const b: any = await res.json().catch(() => ({}));
          if (!res.ok && !(b && /hasn't returned any results|no results/i.test(String(b.error || '')))) throw new Error(b?.error || `HTTP ${res.status}`);
          indexed = Array.isArray(b?.organic_results) && b.organic_results.length > 0;
        } catch (e: any) { msg = 'Google check failed: ' + String(e?.message || e).slice(0, 200); }
        if (indexed !== null) {
          const prev = await this.repo.findOne({ where: { customerId, site: r.site } });
          const row = prev || this.repo.create({ customerId, site: r.site, url: r.url });
          row.googleIndexed = indexed; row.googleCheckedAt = new Date();
          await this.repo.save(row);
        } else if (msg) job.error = msg;
        job.done++;
      });
      job.finishedAt = Date.now();
    })().catch((e) => { job.error = String(e?.message || e); job.finishedAt = Date.now(); });
    return { started: true, links: todo.length };
  }
}
