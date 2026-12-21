import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Customer } from '../customers/customer.entity';
import { NetworkService } from '../network/network.service';
import { NETWORK_SITES } from '../network/sites';
import { Project } from '../projects/project.entity';
import { todayInTz } from '../projects/month-cycle';
import { Layer31Post } from './layer31.entities';
import { LayersService } from './layers.service';
import { analyzeSeo, checkLivePage, SeoMetrics } from './seo-metrics';

// The predefined guest-post sites (Layer 31: 10, 32: 20, 33: 40, 34: 60). Only these are ever used by these Layers.
export const GUEST_SITES: string[] = [
  'https://startupseo.blog', 'https://ranklaunch.blog', 'https://seedtosearch.blog', 'https://growthserp.blog', 'https://startupvision.blog',
  'https://signalloom.blog', 'https://beyondmetrics.blog', 'https://openinkhub.blog', 'https://primenarrative.blog', 'https://nexorapress.blog',
];
export const GUEST_SITES_20: string[] = [
  ...GUEST_SITES,
  'https://nextreach.blog', 'https://startupstack.blog', 'https://growthscript.blog', 'https://blog.openinkhub.cloud', 'https://worldbuzz.wiki',
  'https://hitenneotia.online', 'https://crazyshots.in', 'https://worldbuzz.online', 'https://web.openinkhub.io', 'https://web.epanipuricart.com',
];
export const GUEST_SITES_40: string[] = [
  ...GUEST_SITES_20,
  'https://app.startupseo.blog', 'https://app.ranklaunch.blog', 'https://app.seedtosearch.blog', 'https://app.growthserp.blog', 'https://app.startupvision.blog',
  'https://web.openinkhub.cloud', 'https://app.signalloom.blog', 'https://app.beyondmetrics.blog', 'https://app.openinkhub.blog', 'https://app.primenarrative.blog',
  'https://app.nexorapress.blog', 'https://app.nextreach.blog', 'https://app.startupstack.blog', 'https://app.growthscript.blog', 'https://app.worldbuzz.wiki',
  'https://app.crazyshots.in', 'https://app.hitenneotia.online', 'https://app.worldbuzz.online', 'https://app.openinkhub.io', 'https://app.epanipuricart.com',
];
export const GUEST_SITES_60: string[] = [
  ...GUEST_SITES_40,
  'https://site.crazyshots.in', 'https://site.hitenneotia.online', 'https://site.worldbuzz.online', 'https://site.openinkhub.io', 'https://site.epanipuricart.com',
  'https://site.startupseo.blog', 'https://site.ranklaunch.blog', 'https://site.seedtosearch.blog', 'https://site.growthserp.blog', 'https://site.startupvision.blog',
  'https://site.openinkhub.cloud', 'https://site.signalloom.blog', 'https://site.beyondmetrics.blog', 'https://site.openinkhub.blog', 'https://site.primenarrative.blog',
  'https://site.nexorapress.blog', 'https://site.nextreach.blog', 'https://site.startupstack.blog', 'https://site.growthscript.blog', 'https://site.worldbuzz.wiki',
];
export const PASS_SCORE = 70;
// Layer 31 = Guest Post 10, 32 = Guest Post 20, 33 = Guest Post 40, 34 = Guest Post 60: same engine, different predefined site list and ref prefix.
export const GUEST_LAYERS: Record<number, { sites: string[]; prefix: string }> = {
  31: { sites: GUEST_SITES, prefix: 'gp10' },
  32: { sites: GUEST_SITES_20, prefix: 'gp20' },
  33: { sites: GUEST_SITES_40, prefix: 'gp40' },
  34: { sites: GUEST_SITES_60, prefix: 'gp60' },
};
const cfg = (layer: number) => { const c = GUEST_LAYERS[layer]; if (!c) throw new BadRequestException('Unknown guest post layer.'); return c; };
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
const siteName = (site: string) => NETWORK_SITES.find((s) => s.site === site)?.name || site.replace(/^https?:\/\//, '');
// Whole host (not the first label): app.x.blog and x.blog, or two web.* hosts, must never share a ref.
const slug = (site: string) => site.replace(/^https?:\/\//, '').replace(/[^a-z0-9]+/gi, '-').replace(/-+$/, '').toLowerCase();

@Injectable()
export class Layer31Service {
  private readonly log = new Logger('Layer31');
  private readonly running = new Set<string>();

  constructor(
    @InjectRepository(Layer31Post) private readonly repo: Repository<Layer31Post>,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    @InjectRepository(Customer) private readonly customers: Repository<Customer>,
    private readonly network: NetworkService,
    private readonly layers: LayersService,
  ) {}

  async monthOf(customerId: string, month?: string): Promise<Project> {
    if (month) {
      const idx = parseInt(String(month).replace(/^m/i, ''), 10);
      if (isNaN(idx)) throw new BadRequestException('month is required, e.g. M1.');
      const p = await this.projects.findOne({ where: { customerId, monthIndex: idx } });
      if (!p) throw new NotFoundException(`Month M${idx} does not exist for this customer.`);
      return p;
    }
    const today = todayInTz();
    const all = await this.projects.find({ where: { customerId }, order: { monthIndex: 'ASC' } });
    const p = all.find((x) => x.monthStartDate && x.monthEndDate && x.monthStartDate <= today && today <= x.monthEndDate) || all[0];
    if (!p) throw new NotFoundException('This customer has no months yet.');
    return p;
  }

  // Guest Post is "one of 31-34": a Layer that is not the customer's chosen one cannot be written or published.
  async mustBeSelected(layer: number, customerId: string) {
    if (!(await this.layers.layerSelected(customerId, layer))) throw new BadRequestException('This Guest Post Layer is not the one selected for this customer (Off Page SEO > Backlinks).');
  }

  private async site(layer: number, no: number): Promise<string> {
    const sites = cfg(layer).sites;
    if (!Number.isInteger(no) || no < 1 || no > sites.length) throw new BadRequestException(`Site number must be 1-${sites.length}.`);
    return sites[no - 1];
  }

  // The ten slots of a month exist as soon as the Layer is opened.
  async ensure(layer: number, project: Project): Promise<Layer31Post[]> {
    const { sites, prefix } = cfg(layer);
    const rows = await this.repo.find({ where: { projectId: project.id, layerNo: layer } });
    const have = new Set(rows.map((r) => r.site));
    const add = sites.filter((s) => !have.has(s)).map((site) =>
      this.repo.create({ customerId: project.customerId, projectId: project.id, monthIndex: project.monthIndex, layerNo: layer, site, ref: `${prefix}-m${project.monthIndex}-${slug(site)}`, status: 'draft' }));
    if (add.length) rows.push(...(await this.repo.save(add)));
    return rows.sort((a, b) => sites.indexOf(a.site) - sites.indexOf(b.site));
  }

  async host(customerId: string): Promise<string | null> {
    const c = await this.customers.findOne({ where: { id: customerId } });
    return c?.website || null;
  }

  metricsOf(p: Pick<Layer31Post, 'title' | 'seoTitle' | 'metaDescription' | 'keyword' | 'content'>, targetHost: string | null): SeoMetrics {
    return analyzeSeo({ title: p.title || '', seoTitle: p.seoTitle, metaDescription: p.metaDescription, keyword: p.keyword, content: p.content || '', targetHost });
  }

  private shape(r: Layer31Post, no: number, withBody: boolean) {
    return {
      no, site: r.site, name: siteName(r.site), ref: r.ref, title: r.title, seoTitle: r.seoTitle, metaDescription: r.metaDescription,
      keyword: r.keyword, category: r.category, imageUrl: r.imageUrl, status: r.status, url: r.url, publishedAt: r.publishedAt,
      message: r.message, attempts: r.attempts, seoScore: r.seoScore, metrics: r.metrics, live: r.live, hasContent: !!(r.content && r.content.trim()),
      ...(withBody ? { content: r.content || '' } : {}),
    };
  }

  // ---- Admin ----
  async view(layer: number, customerId: string, month?: string) {
    const p = await this.monthOf(customerId, month);
    const rows = await this.ensure(layer, p);
    const posts = rows.map((r) => this.shape(r, cfg(layer).sites.indexOf(r.site) + 1, false));
    const published = rows.filter((r) => r.status === 'published').length;
    const scored = rows.filter((r) => !!(r.content && r.content.trim()));
    return {
      layer, month: p.monthCode, monthIndex: p.monthIndex, expected: cfg(layer).sites.length, published,
      complete: published === cfg(layer).sites.length, passScore: PASS_SCORE, publishing: this.running.has(customerId + ':' + layer),
      avgScore: scored.length ? Math.round(scored.reduce((a, r) => a + r.seoScore, 0) / scored.length) : 0, posts,
    };
  }

  async get(layer: number, customerId: string, month: string | undefined, no: number) {
    const p = await this.monthOf(customerId, month);
    const site = await this.site(layer, no);
    const row = (await this.ensure(layer, p)).find((r) => r.site === site)!;
    return this.shape(row, no, true);
  }

  async save(layer: number, customerId: string, month: string | undefined, no: number, body: any) {
    await this.mustBeSelected(layer, customerId);
    const p = await this.monthOf(customerId, month);
    const site = await this.site(layer, no);
    const row = (await this.ensure(layer, p)).find((r) => r.site === site)!;
    this.apply(row, body);
    const m = this.metricsOf(row, await this.host(customerId));
    row.metrics = m; row.seoScore = m.score;
    await this.repo.save(row);
    if (row.status !== 'published') await this.layers.markInProgress(customerId, p.monthIndex, layer);
    return this.shape(row, no, true);
  }

  private apply(row: Layer31Post, b: any) {
    const t = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);
    const set = (k: keyof Layer31Post, v: string | undefined) => { if (v !== undefined) (row as any)[k] = v || null; };
    set('title', t(b?.title, 300)); set('seoTitle', t(b?.seoTitle, 200)); set('metaDescription', t(b?.metaDescription, 400));
    set('keyword', t(b?.keyword, 120)); set('category', t(b?.category, 120)); set('imageUrl', t(b?.imageUrl, 500));
    if (typeof b?.content === 'string') row.content = b.content.slice(0, 400000) || null;
  }

  // Metrics for what is typed in the editor, nothing saved.
  async analyze(customerId: string, body: any) {
    const draft: any = {};
    this.apply(draft, body);
    return this.metricsOf(draft, await this.host(customerId));
  }

  async publish(layer: number, customerId: string, month: string | undefined, no: number, force = false) {
    await this.mustBeSelected(layer, customerId);
    const p = await this.monthOf(customerId, month);
    const site = await this.site(layer, no);
    const row = (await this.ensure(layer, p)).find((r) => r.site === site)!;
    return this.publishRow(layer, row, p, no, force);
  }

  private async publishRow(layer: number, row: Layer31Post, p: Project, no: number, force: boolean) {
    const host = await this.host(row.customerId);
    const m = this.metricsOf(row, host);
    row.metrics = m; row.seoScore = m.score;
    const problems: string[] = [];
    if (!row.title) problems.push('Title is required');
    if (!row.keyword) problems.push('Target keyword is required');
    if (!row.content || row.content.trim().length < 50) problems.push('Content (HTML) is required');
    if (!force && m.score < PASS_SCORE) problems.push(`SEO score ${m.score} is below ${PASS_SCORE}. Fix the checks marked red, or publish anyway.`);
    if (problems.length) { await this.repo.save(row); throw new BadRequestException({ message: problems }); }
    row.attempts += 1;
    try {
      const r = await this.network.publishArticleToSite(row.customerId, {
        ref: row.ref, title: row.title!, content: row.content!, status: 'publish', category: row.category || undefined,
        seo_title: row.seoTitle || undefined, meta_description: row.metaDescription || undefined, target_keyword_1: row.keyword!,
        featured_image_url: row.imageUrl || undefined,
        target_keyword_2: (row.sheet as any)?.secondary || undefined, answer_summary: (row.sheet as any)?.aeo || undefined,
      }, row.site);
      if (r.ok) {
        row.status = 'published'; row.url = r.url || row.url; row.publishedAt = row.publishedAt || new Date(); row.message = r.message?.slice(0, 600) || null;
        if (row.url) row.live = await checkLivePage(row.url, row.title!, host);
      } else { row.status = 'error'; row.message = (r.message || `HTTP ${r.http}`).slice(0, 600); }
    } catch (e: any) {
      row.status = 'error';
      const msg = e?.response?.message;
      row.message = String(Array.isArray(msg) ? msg.join('; ') : msg || e.message || 'Failed').slice(0, 600);
    }
    await this.repo.save(row);
    await this.syncLayer(layer, row.customerId, p);
    return this.shape(row, no, false);
  }

  private async syncLayer(layer: number, customerId: string, p: Project) {
    const rows = await this.repo.find({ where: { projectId: p.id, layerNo: layer } });
    const done = rows.filter((r) => r.status === 'published').length;
    if (done === cfg(layer).sites.length) await this.layers.setByMonth(customerId, p.monthIndex, layer, 'done');
    else if (done > 0) await this.layers.markInProgress(customerId, p.monthIndex, layer);
  }

  // Sends every ready post (not yet published, score passes) one site after another in the background.
  async publishAll(layer: number, customerId: string, month?: string) {
    await this.mustBeSelected(layer, customerId);
    if (this.running.has(customerId + ':' + layer)) throw new BadRequestException('Publishing is already running for this customer.');
    const p = await this.monthOf(customerId, month);
    const rows = (await this.ensure(layer, p)).filter((r) => r.status !== 'published' && r.content && r.title && r.keyword);
    if (!rows.length) throw new BadRequestException('No post is ready: each needs a title, keyword and content.');
    this.running.add(customerId + ':' + layer);
    void (async () => {
      try {
        for (const r of rows) {
          try { await this.publishRow(layer, r, p, cfg(layer).sites.indexOf(r.site) + 1, false); } catch (e: any) { this.log.warn(`${r.site}: ${e.message}`); }
        }
      } finally { this.running.delete(customerId + ':' + layer); }
    })();
    return { started: true, posts: rows.length };
  }

  async recheck(layer: number, customerId: string, month: string | undefined, no: number) {
    const p = await this.monthOf(customerId, month);
    const site = await this.site(layer, no);
    const row = (await this.ensure(layer, p)).find((r) => r.site === site)!;
    if (!row.url) throw new BadRequestException('This post is not published yet.');
    row.live = await checkLivePage(row.url, row.title || '', await this.host(customerId));
    await this.repo.save(row);
    return this.shape(row, no, false);
  }

  // ---- Customer panel: only what is published ----
  async customerView(layer: number, wpUserId: string, month?: string) {
    const c = await this.customers.findOne({ where: { wpUserId } });
    if (!c) throw new NotFoundException(`No customer synced for WP user ${wpUserId}`);
    const p = await this.monthOf(c.id, month);
    if (!(await this.layers.layerSelected(c.id, layer))) return { layer, month: p.monthCode, published: 0, expected: cfg(layer).sites.length, complete: false, items: [], notSelected: true };
    const rows = (await this.repo.find({ where: { projectId: p.id, layerNo: layer } })).filter((r) => r.status === 'published' && r.url)
      .sort((a, b) => cfg(layer).sites.indexOf(a.site) - cfg(layer).sites.indexOf(b.site));
    const items = rows.map((r) => {
      const m = (r.metrics || {}) as Partial<SeoMetrics>;
      const lv = (r.live || {}) as any;
      return {
        site: r.site, name: siteName(r.site), date: r.publishedAt ? new Date(r.publishedAt).toISOString().slice(0, 10) : null, url: r.url, title: r.title,
        seoScore: r.seoScore, grade: m.grade || null, words: m.words ?? null, keyword: r.keyword, keywordDensity: m.keywordDensity ?? null,
        readingEase: m.readingEase ?? null, backlinkLive: lv.backlink ?? null, liveHttp: lv.http ?? null,
      };
    });
    const base = { layer, month: p.monthCode, published: items.length, expected: cfg(layer).sites.length, complete: items.length === cfg(layer).sites.length, items };
    if (!items.length) return base;
    const tick = (v: boolean | null) => (v === true ? 'Yes' : v === false ? 'No' : '—');
    const body = items.map((x) => `<tr><td>${esc(x.name)}<br><small>${esc(x.site.replace(/^https?:\/\//, ''))}</small></td><td>${esc(x.date || '')}</td>` +
      `<td><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.url)}</a></td><td><b>${x.seoScore}</b>/100${x.grade ? ' (' + x.grade + ')' : ''}</td>` +
      `<td>${x.words ?? ''}</td><td>${x.keywordDensity != null ? x.keywordDensity + '%' : ''}</td><td>${x.readingEase ?? ''}</td><td>${tick(x.backlinkLive)}</td></tr>`).join('');
    return { ...base, html: `<table class="widefat striped"><thead><tr><th>Site</th><th>Date</th><th>Published URL</th><th>SEO score</th><th>Words</th><th>Keyword density</th><th>Readability</th><th>Backlink live</th></tr></thead><tbody>${body}</tbody></table>` };
  }
}
