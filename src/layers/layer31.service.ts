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

// The ten predefined guest-post sites (Layer 31). Only these are ever used by this Layer.
export const GUEST_SITES: string[] = [
  'https://startupseo.blog', 'https://ranklaunch.blog', 'https://seedtosearch.blog', 'https://growthserp.blog', 'https://startupvision.blog',
  'https://signalloom.blog', 'https://beyondmetrics.blog', 'https://openinkhub.blog', 'https://primenarrative.blog', 'https://nexorapress.blog',
];
export const PASS_SCORE = 70;
const LAYER = 31;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
const siteName = (site: string) => NETWORK_SITES.find((s) => s.site === site)?.name || site.replace(/^https?:\/\//, '');
const slug = (site: string) => site.replace(/^https?:\/\//, '').split('.')[0].replace(/[^a-z0-9]/gi, '').toLowerCase();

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

  private async monthOf(customerId: string, month?: string): Promise<Project> {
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

  private async site(no: number): Promise<string> {
    if (!Number.isInteger(no) || no < 1 || no > GUEST_SITES.length) throw new BadRequestException(`Site number must be 1-${GUEST_SITES.length}.`);
    return GUEST_SITES[no - 1];
  }

  // The ten slots of a month exist as soon as the Layer is opened.
  private async ensure(project: Project): Promise<Layer31Post[]> {
    const rows = await this.repo.find({ where: { projectId: project.id } });
    const have = new Set(rows.map((r) => r.site));
    const add = GUEST_SITES.filter((s) => !have.has(s)).map((site) =>
      this.repo.create({ customerId: project.customerId, projectId: project.id, monthIndex: project.monthIndex, site, ref: `gp10-m${project.monthIndex}-${slug(site)}`, status: 'draft' }));
    if (add.length) rows.push(...(await this.repo.save(add)));
    return rows.sort((a, b) => GUEST_SITES.indexOf(a.site) - GUEST_SITES.indexOf(b.site));
  }

  private async host(customerId: string): Promise<string | null> {
    const c = await this.customers.findOne({ where: { id: customerId } });
    return c?.website || null;
  }

  private metricsOf(p: Pick<Layer31Post, 'title' | 'seoTitle' | 'metaDescription' | 'keyword' | 'content'>, targetHost: string | null): SeoMetrics {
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
  async view(customerId: string, month?: string) {
    const p = await this.monthOf(customerId, month);
    const rows = await this.ensure(p);
    const posts = rows.map((r) => this.shape(r, GUEST_SITES.indexOf(r.site) + 1, false));
    const published = rows.filter((r) => r.status === 'published').length;
    const scored = rows.filter((r) => !!(r.content && r.content.trim()));
    return {
      layer: LAYER, month: p.monthCode, monthIndex: p.monthIndex, expected: GUEST_SITES.length, published,
      complete: published === GUEST_SITES.length, passScore: PASS_SCORE, publishing: this.running.has(customerId),
      avgScore: scored.length ? Math.round(scored.reduce((a, r) => a + r.seoScore, 0) / scored.length) : 0, posts,
    };
  }

  async get(customerId: string, month: string | undefined, no: number) {
    const p = await this.monthOf(customerId, month);
    const site = await this.site(no);
    const row = (await this.ensure(p)).find((r) => r.site === site)!;
    return this.shape(row, no, true);
  }

  async save(customerId: string, month: string | undefined, no: number, body: any) {
    const p = await this.monthOf(customerId, month);
    const site = await this.site(no);
    const row = (await this.ensure(p)).find((r) => r.site === site)!;
    this.apply(row, body);
    const m = this.metricsOf(row, await this.host(customerId));
    row.metrics = m; row.seoScore = m.score;
    await this.repo.save(row);
    if (row.status !== 'published') await this.layers.markInProgress(customerId, p.monthIndex, LAYER);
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

  async publish(customerId: string, month: string | undefined, no: number, force = false) {
    const p = await this.monthOf(customerId, month);
    const site = await this.site(no);
    const row = (await this.ensure(p)).find((r) => r.site === site)!;
    return this.publishRow(row, p, no, force);
  }

  private async publishRow(row: Layer31Post, p: Project, no: number, force: boolean) {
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
    await this.syncLayer(row.customerId, p);
    return this.shape(row, no, false);
  }

  private async syncLayer(customerId: string, p: Project) {
    const rows = await this.repo.find({ where: { projectId: p.id } });
    const done = rows.filter((r) => r.status === 'published').length;
    if (done === GUEST_SITES.length) await this.layers.setByMonth(customerId, p.monthIndex, LAYER, 'done');
    else if (done > 0) await this.layers.markInProgress(customerId, p.monthIndex, LAYER);
  }

  // Sends every ready post (not yet published, score passes) one site after another in the background.
  async publishAll(customerId: string, month?: string) {
    if (this.running.has(customerId)) throw new BadRequestException('Publishing is already running for this customer.');
    const p = await this.monthOf(customerId, month);
    const rows = (await this.ensure(p)).filter((r) => r.status !== 'published' && r.content && r.title && r.keyword);
    if (!rows.length) throw new BadRequestException('No post is ready: each needs a title, keyword and content.');
    this.running.add(customerId);
    void (async () => {
      try {
        for (const r of rows) {
          try { await this.publishRow(r, p, GUEST_SITES.indexOf(r.site) + 1, false); } catch (e: any) { this.log.warn(`${r.site}: ${e.message}`); }
        }
      } finally { this.running.delete(customerId); }
    })();
    return { started: true, posts: rows.length };
  }

  async recheck(customerId: string, month: string | undefined, no: number) {
    const p = await this.monthOf(customerId, month);
    const site = await this.site(no);
    const row = (await this.ensure(p)).find((r) => r.site === site)!;
    if (!row.url) throw new BadRequestException('This post is not published yet.');
    row.live = await checkLivePage(row.url, row.title || '', await this.host(customerId));
    await this.repo.save(row);
    return this.shape(row, no, false);
  }

  // ---- Customer panel: only what is published ----
  async customerView(wpUserId: string, month?: string) {
    const c = await this.customers.findOne({ where: { wpUserId } });
    if (!c) throw new NotFoundException(`No customer synced for WP user ${wpUserId}`);
    const p = await this.monthOf(c.id, month);
    const rows = (await this.repo.find({ where: { projectId: p.id } })).filter((r) => r.status === 'published' && r.url)
      .sort((a, b) => GUEST_SITES.indexOf(a.site) - GUEST_SITES.indexOf(b.site));
    const items = rows.map((r) => {
      const m = (r.metrics || {}) as Partial<SeoMetrics>;
      const lv = (r.live || {}) as any;
      return {
        site: r.site, name: siteName(r.site), date: r.publishedAt ? new Date(r.publishedAt).toISOString().slice(0, 10) : null, url: r.url, title: r.title,
        seoScore: r.seoScore, grade: m.grade || null, words: m.words ?? null, keyword: r.keyword, keywordDensity: m.keywordDensity ?? null,
        readingEase: m.readingEase ?? null, backlinkLive: lv.backlink ?? null, liveHttp: lv.http ?? null,
      };
    });
    const base = { layer: LAYER, month: p.monthCode, published: items.length, expected: GUEST_SITES.length, complete: items.length === GUEST_SITES.length, items };
    if (!items.length) return base;
    const tick = (v: boolean | null) => (v === true ? 'Yes' : v === false ? 'No' : '—');
    const body = items.map((x) => `<tr><td>${esc(x.name)}<br><small>${esc(x.site.replace(/^https?:\/\//, ''))}</small></td><td>${esc(x.date || '')}</td>` +
      `<td><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.url)}</a></td><td><b>${x.seoScore}</b>/100${x.grade ? ' (' + x.grade + ')' : ''}</td>` +
      `<td>${x.words ?? ''}</td><td>${x.keywordDensity != null ? x.keywordDensity + '%' : ''}</td><td>${x.readingEase ?? ''}</td><td>${tick(x.backlinkLive)}</td></tr>`).join('');
    return { ...base, html: `<table class="widefat striped"><thead><tr><th>Site</th><th>Date</th><th>Published URL</th><th>SEO score</th><th>Words</th><th>Keyword density</th><th>Readability</th><th>Backlink live</th></tr></thead><tbody>${body}</tbody></table>` };
  }
}
