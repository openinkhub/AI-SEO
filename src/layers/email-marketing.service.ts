import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Layer31Post } from './layer31.entities';
import { IndexStatusService } from '../network/index-status.service';
import { normalizeUrl } from '../network/index-status';
import { SiteMetricsService } from '../network/site-metrics.service';

export type PickType = 'business_profile' | 'guest_post' | 'admin_article' | 'editorial';
export const PICK_LABEL: Record<PickType, string> = {
  business_profile: 'Business Profile', guest_post: 'Guest Post', admin_article: 'Admin Published Article', editorial: 'Editorial Article',
};
const ORDER: PickType[] = ['business_profile', 'guest_post', 'admin_article', 'editorial'];
const TOP = 20;
const MIN_DA = 40;

const hostOf = (u: string): string => { try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };
const pathOf = (u: string): string => { try { return new URL(u).pathname.replace(/\/+$/, ''); } catch { return ''; } };
const ms = (v: unknown): number => { const t = v ? new Date(v as any).getTime() : 0; return Number.isNaN(t) ? 0 : t; };

interface Cand { type: PickType; url: string; host: string; da: number; at: number; coverage: string; sitemap: 'ok' | 'not_read'; }

// Email marketing (admin, all customers): ONE link for each of the four kinds, taken from the indexing list - only Google-indexed links on the
// top 20 main sites with DA 40+ (the Master sheet numbers). A link whose site's sitemap was read in Search Console with a problem is skipped.
// Order of choice: highest DA site first, then the newest link.
@Injectable()
export class EmailMarketingService {
  constructor(
    @InjectRepository(Layer31Post) private readonly posts: Repository<Layer31Post>,
    private readonly indexing: IndexStatusService,
    private readonly metrics: SiteMetricsService,
  ) {}

  async urls() {
    const q = (sql: string): Promise<any[]> => this.posts.manager.query(sql);
    // 1. the top 20 main sites with DA 40+
    const mains = this.metrics.master().items
      .filter((x) => x.kind === 'main' && x.da !== null && (x.da as number) >= MIN_DA)
      .sort((a, b) => (b.da as number) - (a.da as number) || a.host.localeCompare(b.host))
      .slice(0, TOP);
    const top = new Map(mains.map((m) => [m.host.toLowerCase(), m]));

    // 2. the indexing list: Google says indexed
    const indexed = await q("SELECT url, googleCoverage, googleLastCrawl, checkedAt FROM index_status WHERE googleIndexed = 1");
    // 3. what each link is
    const keyOf = (u: unknown) => normalizeUrl(String(u || ''));
    const bp = new Map<string, number>(); (await q("SELECT url, updatedAt FROM network_results WHERE kind = 'profile' AND url IS NOT NULL AND url <> ''")).forEach((r) => bp.set(keyOf(r.url), ms(r.updatedAt)));
    const skip = new Set<string>(); (await q("SELECT url FROM network_results WHERE kind IN ('author', 'account', 'keys') AND url IS NOT NULL AND url <> ''")).forEach((r) => skip.add(keyOf(r.url)));
    const gp = new Map<string, number>(); (await q("SELECT url, publishedAt, updatedAt FROM layer31_posts WHERE status = 'published' AND url IS NOT NULL AND url <> ''")).forEach((r) => gp.set(keyOf(r.url), ms(r.publishedAt || r.updatedAt)));
    const art = new Map<string, number>(); (await q("SELECT url, updatedAt FROM network_articles WHERE status IN ('created', 'updated') AND url IS NOT NULL AND url <> ''")).forEach((r) => art.set(keyOf(r.url), ms(r.updatedAt)));

    // 4. the sitemap of each main site, as last read in Search Console (kept in memory: empty after an Engine restart)
    const sm = new Map<string, boolean>();
    for (const r of this.indexing.sitemapState().rows) {
      const h = hostOf(r.sitemap);
      if (!h || r.sitemap.startsWith('(')) continue;
      const ok = !r.problem && !r.errors && (r.http === null || r.http < 400);
      sm.set(h, (sm.get(h) ?? true) && ok);
    }

    const cands: Cand[] = [];
    let skippedSitemap = 0;
    for (const r of indexed) {
      const url = String(r.url || '');
      const host = hostOf(url);
      const m = top.get(host);
      if (!m || pathOf(url).length < 2) continue; // only articles / pages on a main site, not its home page
      const k = keyOf(url);
      if (skip.has(k)) continue;
      const known = sm.has(host);
      if (known && sm.get(host) === false) { skippedSitemap++; continue; }
      const type: PickType = bp.has(k) ? 'business_profile' : gp.has(k) ? 'guest_post' : art.has(k) ? 'admin_article' : 'editorial';
      const at = bp.get(k) || gp.get(k) || art.get(k) || ms(r.googleLastCrawl) || ms(r.checkedAt);
      cands.push({ type, url, host, da: m.da as number, at, coverage: String(r.googleCoverage || ''), sitemap: known ? 'ok' : 'not_read' });
    }
    cands.sort((a, b) => b.da - a.da || b.at - a.at);

    const picks = ORDER.map((t) => {
      const list = cands.filter((c) => c.type === t);
      const c = list[0];
      return {
        type: t, label: PICK_LABEL[t], candidates: list.length,
        pick: c ? { url: c.url, host: c.host, name: top.get(c.host)?.name || c.host, da: c.da, date: c.at ? new Date(c.at).toISOString().slice(0, 10) : null, coverage: c.coverage, sitemap: c.sitemap } : null,
      };
    });
    return {
      rule: `One Google-indexed link per kind, from the top ${TOP} main sites with DA ${MIN_DA}+ (highest DA first, then newest).`,
      sites: mains.map((m) => ({ host: m.host, name: m.name, da: m.da })),
      indexedTotal: indexed.length, onTopSites: cands.length, skippedSitemap,
      sitemapRead: sm.size > 0,
      picks,
    };
  }
}
