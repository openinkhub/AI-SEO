import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Layer31Post } from './layer31.entities';
import { EmailSnapshot } from './email-snapshot.entity';
import { EmailPageSpeed } from './email-pagespeed.entity';
import { scoreCards, ScoreCards } from './email-score';
import { runPageSpeed } from '../customer-apis/pagespeed';
import { IndexStatusService } from '../network/index-status.service';
import { normalizeUrl, urlKey } from '../network/index-status';
import { SiteMetricsService } from '../network/site-metrics.service';
import { NetworkReportsService } from '../network/network-reports.service';
import { GlobalApisService } from '../customer-apis/global-apis.service';
import { runUnlimited } from '../network/call-limit';

export type PickType = 'business_profile' | 'guest_post' | 'admin_article' | 'editorial';
type Pool = 'business_profile' | 'guest_post' | 'admin';
// The three own domains (any of their sites) carry the admin-published articles: openinkhub.io -> Admin Published Article, openinkhub.cloud -> Admin Published Article, seedtosearch.blog -> Editorial Article.
const OWN_ROOTS = ['openinkhub.io', 'openinkhub.cloud', 'seedtosearch.blog'];
const rootOf = (h: string): string => OWN_ROOTS.find((r) => h === r || h.endsWith('.' + r)) || '';
const SLOTS: { type: PickType; pool: Pool; label: string; root?: string }[] = [
  { type: 'business_profile', pool: 'business_profile', label: 'Business Profile' },
  { type: 'guest_post', pool: 'guest_post', label: 'Guest Post' },
  { type: 'admin_article', pool: 'admin', label: 'Admin Published Article', root: OWN_ROOTS[0] },
  { type: 'admin_article', pool: 'admin', label: 'Admin Published Article', root: OWN_ROOTS[1] },
  { type: 'editorial', pool: 'admin', label: 'Editorial Article', root: OWN_ROOTS[2] },
];
const TOP = 20;
const MIN_DA = 40;

const hostOf = (u: string): string => { try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };
const pathOf = (u: string): string => { try { return new URL(u).pathname.replace(/\/+$/, ''); } catch { return ''; } };
const ms = (v: unknown): number => { const t = v ? new Date(v as any).getTime() : 0; return Number.isNaN(t) ? 0 : t; };
const trimUrl = (u: string) => String(u || '').replace(/\/+$/, '');
const snapKey = (u: string) => urlKey(normalizeUrl(u));

interface Cand { pool: Pool; main: boolean; root: string; url: string; host: string; da: number | null; pa: number | null; ss: number | null; at: number; coverage: string; sitemap: 'ok' | 'not_read'; }
export interface Pick { url: string; host: string; name: string; da: number | null; pa: number | null; ss: number | null; sitemapNote: string; date: string | null; coverage: string; sitemap: 'ok' | 'not_read'; }
export interface Audit {
  found: boolean; score: number | null; band: string; title: string; kind: string;
  counts: { pass: number; warn: number; fail: number; info: number };
  attention: { label: string; status: string; detail: string }[];
  live: { status: number | null; noindex: boolean | null; canonicalOk: boolean | null; h1: number | null; schema: string[] };
  links: { total: number; broken: number; internal: number; external: number; dofollow: number };
  published: string; modified: string; checkedAt: string;
  // SEO / AEO / GEO / AIO cards and the E-E-A-T score, worked out from this audit's checks
  cards: ScoreCards | null;
}
export interface PageSpeedOut {
  url: string; capturedAt: string; strategy: string;
  scores: { performance: number | null; accessibility: number | null; bestPractices: number | null; seo: number | null };
  metrics: { label: string; value: string }[];
}
export interface Snapshot {
  url: string; capturedAt: string; query: string; found: boolean; position: number | null; title: string; link: string; displayedLink: string;
  snippet: string; totalResults: number | null; googleUrl: string; results: { position: number; title: string; link: string; snippet: string }[]; error: string;
}
export interface PickOut { slot: number; type: PickType; label: string; candidates: number; pick: Pick | null; audit: Audit | null; snapshot: Snapshot | null; pagespeed: PageSpeedOut | null; }

// Email marketing (admin, all customers): FIVE links - Business Profile and Guest Post from the top main sites, the two Admin Published Articles and the Editorial Article from the own domains (openinkhub.io, openinkhub.cloud, seedtosearch.blog) - taken from the indexing list - Business Profile, Guest Post, two Admin Published Articles and one Editorial
// Article (the admin's own articles on the network sites) - each on a DIFFERENT main site. Only Google-indexed links on the top 20 main sites with DA 40+; a site
// whose Search Console sitemap shows a problem is skipped. Choice: highest DA site first, then the newest link. Each link comes with its site SEO audit and a
// saved Google site: snapshot (SerpApi); the whole is one branded PDF.
@Injectable()
export class EmailMarketingService {
  constructor(
    @InjectRepository(Layer31Post) private readonly posts: Repository<Layer31Post>,
    @InjectRepository(EmailSnapshot) private readonly snaps: Repository<EmailSnapshot>,
    @InjectRepository(EmailPageSpeed) private readonly pspeed: Repository<EmailPageSpeed>,
    private readonly indexing: IndexStatusService,
    private readonly metrics: SiteMetricsService,
    private readonly globalApis: GlobalApisService,
    private readonly reports: NetworkReportsService,
  ) {}

  private q(sql: string, params: unknown[] = []): Promise<any[]> { return this.posts.manager.query(sql, params); }

  async urls() {
    const mains = this.metrics.master().items
      .filter((x) => x.kind === 'main' && x.da !== null && (x.da as number) >= MIN_DA)
      .sort((a, b) => (b.da as number) - (a.da as number) || a.host.localeCompare(b.host))
      .slice(0, TOP);
    const top = new Map(mains.map((m) => [m.host.toLowerCase(), m]));
    const masterItems = new Map(this.metrics.master().items.map((m) => [m.host.toLowerCase(), m]));

    const indexed = await this.q("SELECT url, googleCoverage, googleLastCrawl, checkedAt FROM index_status WHERE googleIndexed = 1");
    const keyOf = (u: unknown) => normalizeUrl(String(u || ''));
    // What each link is: the SEO audit reports say it (business_profile / author_article = guest post / admin_article = published by the admin on the site).
    const kindOf = new Map<string, { pool: Pool; at: number }>();
    for (const r of await this.q("SELECT url, kind, JSON_UNQUOTE(JSON_EXTRACT(report, '$.published')) AS published, checkedAt FROM network_reports WHERE url <> ''")) {
      const pool: Pool | null = r.kind === 'business_profile' ? 'business_profile' : r.kind === 'author_article' ? 'guest_post' : r.kind === 'admin_article' ? 'admin' : null;
      if (pool) kindOf.set(keyOf(r.url), { pool, at: ms(r.published) || Number(r.checkedAt) * 1000 || 0 });
    }
    for (const r of await this.q("SELECT url, updatedAt FROM network_results WHERE kind = 'profile' AND url IS NOT NULL AND url <> ''")) if (!kindOf.has(keyOf(r.url))) kindOf.set(keyOf(r.url), { pool: 'business_profile', at: ms(r.updatedAt) });
    for (const r of await this.q("SELECT url, publishedAt, updatedAt FROM layer31_posts WHERE status = 'published' AND url IS NOT NULL AND url <> ''")) kindOf.set(keyOf(r.url), { pool: 'guest_post', at: ms(r.publishedAt || r.updatedAt) });
    for (const r of await this.q("SELECT url, ref, updatedAt FROM network_articles WHERE status IN ('created', 'updated') AND url IS NOT NULL AND url <> ''")) {
      if (!kindOf.has(keyOf(r.url)) && !/^gp\d+/i.test(String(r.ref || ''))) kindOf.set(keyOf(r.url), { pool: 'admin', at: ms(r.updatedAt) });
    }

    // The sitemap of each main site as last read in Search Console (kept in memory: empty after an Engine restart).
    const sm = new Map<string, boolean>();
    const smNote = new Map<string, string>();
    for (const r of this.indexing.sitemapState().rows) {
      const h = hostOf(r.sitemap);
      if (!h || r.sitemap.startsWith('(')) continue;
      const ok = !r.problem && !r.errors && (r.http === null || r.http < 400);
      sm.set(h, (sm.get(h) ?? true) && ok);
      if (ok) smNote.set(h, [r.lastDownloaded ? 'read ' + String(r.lastDownloaded).slice(0, 10) : '', r.urls ? r.urls + ' URLs' : ''].filter(Boolean).join(', '));
    }

    const cands: Cand[] = [];
    let skippedSitemap = 0;
    for (const r of indexed) {
      const url = String(r.url || '');
      const host = hostOf(url);
      const m = top.get(host), root = rootOf(host);
      if ((!m && !root) || pathOf(url).length < 2) continue; // an article / page on a top main site or an own domain, not its home page
      const k = kindOf.get(keyOf(url));
      if (!k) continue; // not an audited article / profile (template pages, author pages ...)
      const known = sm.has(host);
      if (known && sm.get(host) === false) { skippedSitemap++; continue; }
      const own = masterItems.get(host);
      const mi: any = m || own || null;
      cands.push({ pool: k.pool, main: !!m, root, url, host, da: mi && mi.da !== null && mi.da !== undefined ? (mi.da as number) : null, pa: mi && mi.pa !== null && mi.pa !== undefined ? (mi.pa as number) : null, ss: mi && mi.ss !== null && mi.ss !== undefined ? (mi.ss as number) : null, at: k.at || ms(r.googleLastCrawl) || ms(r.checkedAt), coverage: String(r.googleCoverage || ''), sitemap: known ? 'ok' : 'not_read' });
    }
    cands.sort((a, b) => (b.da ?? 0) - (a.da ?? 0) || b.at - a.at);

    // One link per slot; a site is never used twice.
    const usedHosts = new Set<string>(), usedUrls = new Set<string>();
    const picks: PickOut[] = [];
    for (let i = 0; i < SLOTS.length; i++) {
      const s = SLOTS[i];
      // an own-domain slot takes the newest audited article of that domain (any of its sites); the others take the top main sites (highest DA, then newest)
      const list = s.root ? cands.filter((c) => c.root === s.root && c.pool === s.pool).sort((a, b) => b.at - a.at) : cands.filter((c) => c.main && c.pool === s.pool);
      const c = list.find((x) => !usedHosts.has(x.host) && !usedUrls.has(x.url));
      if (c) { usedHosts.add(c.host); usedUrls.add(c.url); }
      picks.push({
        slot: i + 1, type: s.type, label: s.label, candidates: list.length,
        pick: c ? { url: c.url, host: c.host, name: top.get(c.host)?.name || masterItems.get(c.host)?.name || c.host, da: c.da, pa: c.pa, ss: c.ss, sitemapNote: smNote.get(c.host) || '', date: c.at ? new Date(c.at).toISOString().slice(0, 10) : null, coverage: c.coverage, sitemap: c.sitemap } : null,
        audit: null, snapshot: null, pagespeed: null,
      });
    }
    // Audit + saved snapshot of each chosen link.
    const have = new Map((await this.snaps.find()).map((x) => [x.urlKey, x]));
    const haveSpeed = new Map((await this.pspeed.find()).map((x) => [x.urlKey, x]));
    for (const p of picks) {
      if (!p.pick) continue;
      p.audit = await this.auditOf(p.pick.url);
      const ps = haveSpeed.get(snapKey(p.pick.url));
      if (ps) { try { p.pagespeed = { ...JSON.parse(ps.data), url: ps.url, capturedAt: ps.capturedAt.toISOString() }; } catch { /* unreadable: run it again */ } }
      const sn = have.get(snapKey(p.pick.url));
      if (sn) { try { p.snapshot = { ...JSON.parse(sn.data), url: sn.url, capturedAt: sn.capturedAt.toISOString() }; } catch { /* unreadable: capture again */ } }
    }
    return {
      rule: `Links on the Google indexing list from the top ${TOP} main sites with DA ${MIN_DA}+ (highest DA first, then newest). The Admin Published Articles and the Editorial Article come from ${OWN_ROOTS.join(', ')} (newest first). Every link is on a different site.`,
      sites: mains.map((m) => ({ host: m.host, name: m.name, da: m.da })),
      indexedTotal: indexed.length, onTopSites: cands.length, skippedSitemap, sitemapRead: sm.size > 0,
      picks,
    };
  }

  // The site's own SEO audit of the page (collected by the Engine from the network sites).
  // Asks the sites to run the SEO audit again for the current picks only; the next sync (started here after two minutes) stores the new reports.
  async reaudit() { return runUnlimited(() => this.reauditNow()); }

  // Owner's button: allowed again the same day (see runUnlimited), for the current picks only.
  private async reauditNow() {
    const d = await this.urls();
    const items: { slot: number; label: string; url: string; state: string }[] = [];
    const sites = new Set<string>();
    let ok = 0;
    for (const p of d.picks) {
      if (!p.pick) { items.push({ slot: p.slot, label: p.label, url: '', state: 'No link picked' }); continue; }
      const rows = await this.q("SELECT site, type, itemId FROM network_reports WHERE TRIM(TRAILING '/' FROM url) = ? LIMIT 1", [trimUrl(p.pick.url)]);
      if (!rows.length) { items.push({ slot: p.slot, label: p.label, url: p.pick.url, state: 'No stored audit to re-run' }); continue; }
      try {
        const r = await this.reports.recheck({ site: rows[0].site, type: rows[0].type, id: Number(rows[0].itemId) });
        const good = r.ok > 0;
        if (good) { ok++; sites.add(String(rows[0].site)); }
        items.push({ slot: p.slot, label: p.label, url: p.pick.url, state: good ? 'Asked the site to re-audit' : (r.errors[0] || 'The site did not answer') });
      } catch (e) { items.push({ slot: p.slot, label: p.label, url: p.pick.url, state: (e as Error).message }); }
    }
    if (sites.size) setTimeout(() => { this.reports.start([...sites], false).catch(() => undefined); }, 120000);
    return { asked: items.length, ok, items };
  }

  async auditOf(url: string): Promise<Audit> {
    const empty: Audit = { found: false, score: null, band: '', title: '', kind: '', counts: { pass: 0, warn: 0, fail: 0, info: 0 }, attention: [], live: { status: null, noindex: null, canonicalOk: null, h1: null, schema: [] }, links: { total: 0, broken: 0, internal: 0, external: 0, dofollow: 0 }, published: '', modified: '', checkedAt: '', cards: null };
    const rows = await this.q("SELECT report, score, band, title, kind, checkedAt FROM network_reports WHERE TRIM(TRAILING '/' FROM url) = ? LIMIT 1", [trimUrl(url)]);
    if (!rows.length) return empty;
    const r = rows[0];
    let j: any = {}; try { j = JSON.parse(r.report); } catch { /* the score still shows */ }
    const c = j.counts && typeof j.counts === 'object' ? j.counts : {};
    const links: any[] = Array.isArray(j.links) ? j.links : [];
    const live = j.live && typeof j.live === 'object' ? j.live : {};
    const when = (v: unknown) => { const t = ms(v); return t ? new Date(t).toISOString().slice(0, 10) : ''; };
    return {
      found: true, score: Number(r.score) || 0, band: String(r.band || ''), title: String(r.title || j.title || ''), kind: String(r.kind || ''),
      counts: { pass: +c.pass || 0, warn: +c.warn || 0, fail: +c.fail || 0, info: +c.info || 0 },
      attention: (Array.isArray(j.failed) ? j.failed : []).map((x: any) => ({ label: String(x?.label || x?.key || ''), status: String(x?.status || ''), detail: String(x?.detail || '').slice(0, 500) })).filter((x: any) => x.label),
      live: { status: live.status ?? null, noindex: typeof live.noindex === 'boolean' ? live.noindex : null, canonicalOk: typeof live.canonical_ok === 'boolean' ? live.canonical_ok : null, h1: live.h1 ?? null, schema: Array.isArray(live.schema) ? live.schema.map(String) : [] },
      links: { total: links.length, broken: links.filter((x) => x && x.ok === false).length, internal: links.filter((x) => x && x.internal).length, external: links.filter((x) => x && x.internal === false).length, dofollow: links.filter((x) => x && x.dofollow).length },
      published: when(j.published), modified: when(j.modified), checkedAt: Number(r.checkedAt) ? new Date(Number(r.checkedAt) * 1000).toISOString().slice(0, 10) : '',
      cards: scoreCards({
        kind: String(r.kind || ''), failed: Array.isArray(j.failed) ? j.failed : [],
        authorVerified: j.author && typeof j.author === 'object' ? !!j.author.verified : null,
        businessLinkFound: j.business_link && typeof j.business_link === 'object' ? !!j.business_link.found : null,
      }),
    };
  }

  // Google PageSpeed Insights (mobile) for the chosen links: Performance, Accessibility, Best Practices, SEO and the main timings. Uses the key from Global API Settings.
  async capturePagespeed(force: boolean) {
    const keys = await this.globalApis.getKeys();
    const apiKey = keys['pagespeed']?.apiKey;
    if (!apiKey) throw new BadRequestException('PageSpeed has no key yet. Add and enable PageSpeed in Global API Settings.');
    const data = await this.urls();
    const todo = data.picks.filter((p) => p.pick && (force || !p.pagespeed));
    const items: { slot: number; label: string; state: string }[] = [];
    for (let i = 0; i < todo.length; i += 3) {
      await Promise.all(todo.slice(i, i + 3).map(async (p) => {
        const url = p.pick!.url;
        try {
          const r = await runPageSpeed(url, apiKey as string, 90000);
          await this.pspeed.save(this.pspeed.create({ urlKey: snapKey(url), url, capturedAt: new Date(), data: JSON.stringify({ strategy: r.strategy, scores: r.scores, metrics: r.metrics }) }));
          items.push({ slot: p.slot, label: p.label, state: 'ok' });
        } catch (e) { items.push({ slot: p.slot, label: p.label, state: (e as Error).message.slice(0, 220) }); }
      }));
    }
    return { asked: todo.length, ok: items.filter((x) => x.state === 'ok').length, items: items.sort((a, b) => a.slot - b.slot) };
  }

  // One Google snapshot per chosen link: SerpApi "site:<address>" search (1 search each). `force` asks again for links that already have one.
  async capture(force: boolean) {
    const data = await this.urls();
    const keys = await this.globalApis.getKeys();
    const apiKey = keys['serpapi']?.apiKey;
    if (!apiKey) throw new BadRequestException('SerpApi has no key yet. Add and enable SerpApi in Global API Settings.');
    const todo = data.picks.filter((p) => p.pick && (force || !p.snapshot));
    const gl = (process.env.SERP_GL || 'in').toLowerCase();
    const failed = new Map<number, Snapshot>();
    for (const p of todo) {
      const url = p.pick!.url;
      const query = 'site:' + url.replace(/^https?:\/\//, '').replace(/\/+$/, '');
      const out: any = { query, found: false, position: null, title: '', link: '', displayedLink: '', snippet: '', totalResults: null, googleUrl: '', results: [], error: '' };
      try {
        const qs = new URLSearchParams({ engine: 'google', q: query, num: '3', hl: 'en', gl, api_key: apiKey });
        const res = await fetch(`https://serpapi.com/search.json?${qs}`, { signal: AbortSignal.timeout(45000) });
        const b: any = await res.json().catch(() => ({}));
        const none = /hasn't returned any results|no results/i.test(String(b?.error || ''));
        if (!res.ok && !none) throw new Error(b?.error || `HTTP ${res.status}`);
        const org: any[] = Array.isArray(b?.organic_results) ? b.organic_results : [];
        out.results = org.slice(0, 3).map((x, i) => ({ position: Number(x.position) || i + 1, title: String(x.title || ''), link: String(x.link || ''), snippet: String(x.snippet || '').slice(0, 400) }));
        const first = org[0];
        if (first) Object.assign(out, { found: true, position: Number(first.position) || 1, title: String(first.title || ''), link: String(first.link || ''), displayedLink: String(first.displayed_link || ''), snippet: String(first.snippet || '').slice(0, 400) });
        out.totalResults = b?.search_information?.total_results ?? null;
        out.googleUrl = String(b?.search_metadata?.google_url || '');
      } catch (e: any) { out.error = 'Snapshot failed: ' + String(e?.message || e).slice(0, 200); }
      if (!out.error) await this.snaps.save(this.snaps.create({ urlKey: snapKey(url), url, capturedAt: new Date(), data: JSON.stringify(out) }));
      else failed.set(p.slot, { url, capturedAt: new Date().toISOString(), ...out });
    }
    const fresh = await this.urls();
    // a failed capture keeps its error text in the answer (nothing is saved for it)
    for (const p of fresh.picks) { const f = failed.get(p.slot); if (f && !p.snapshot) p.snapshot = f; }
    return fresh;
  }
}
