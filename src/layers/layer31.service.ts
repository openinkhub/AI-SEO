import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Customer } from '../customers/customer.entity';
import { NetworkService } from '../network/network.service';
import { NetworkReportsService } from '../network/network-reports.service';
import { IndexStatusService } from '../network/index-status.service';
import { INDEX_HEAD_HTML, IndexBrief, indexCellsHtml } from '../network/index-status';
import type { ArticleInput } from '../network/network-map';
import { NETWORK_SITES } from '../network/sites';
import { SiteMetricsService } from '../network/site-metrics.service';
import { Project } from '../projects/project.entity';
import { todayInTz } from '../projects/month-cycle';
import { Layer31Plan, planView, sheetOf } from './layer31-plan';
import { Layer31Post } from './layer31.entities';
import { INTERNAL_REVIEW, applyReview, reviewItems, reviewState } from './internal-review';
import { hasLinkTo } from './docx-article';
import { AuditResult, linkAndImageChecks, prePublishChecks, summarize } from './prepublish-audit';
import { LayersService } from './layers.service';
import { analyzeSeo, checkLivePage, SeoMetrics } from './seo-metrics';
import { GUEST_SITES, GUEST_SITES_20, GUEST_SITES_30, GUEST_SITES_60, LEGACY_GUEST_LISTS, PLAN_GUEST_LISTS } from './guest-sites';
import { GuestInput, WebsitePublishService } from '../website-publish/website-publish.service';

export { GUEST_SITES, GUEST_SITES_20, GUEST_SITES_30, GUEST_SITES_60 };
// Customers created before this moment keep the site lists their plan had.
const LEGACY_BEFORE = new Date('2027-01-01T00:00:00Z');
export const PASS_SCORE = 70;
const MIN_EDIT_PLUGIN = '4.18.23'; // editing a published article (same ref) and the slug field
const MIN_PLUGIN = '4.18.21'; // first plugin version with target_url, featured_image_alt, check_only and the detailed screening answer
const olderThan = (a: string, b: string): boolean => { const x = a.split('.').map((n) => parseInt(n, 10) || 0), y = b.split('.').map((n) => parseInt(n, 10) || 0); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); return false; };

// The guest site's screening answer (plugin 4.18.21+) as one readable line: failed rules, score and counts.
export function fmtScreening(sc: any): string {
  if (!sc || typeof sc !== 'object') return '';
  const out: string[] = [];
  const list = (v: unknown) => (Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))) : v ? [String(v)] : []);
  const reasons = list(sc.reasons); if (reasons.length) out.push(reasons.join(' '));
  const blocking = list(sc.blocking); if (blocking.length) out.push(`Blocking: ${blocking.join(', ')}.`);
  if (sc.score !== undefined) out.push(`Score ${sc.score}${sc.pass_score !== undefined ? ' (pass ' + sc.pass_score + ')' : ''}.`);
  const c = sc.counts || sc.stats || sc;
  const keys: [string, string][] = [['words', 'words'], ['paragraphs', 'paragraphs'], ['sentences', 'sentences'], ['avg_sentence_length', 'avg sentence'], ['avg_sentence_words', 'avg sentence'], ['title_chars', 'title chars'], ['target_links', 'target links'], ['external_links', 'external links'], ['inline_images', 'inline images']];
  const seen = new Set<string>(); const cs: string[] = [];
  for (const [k, l] of keys) if (c && c[k] !== undefined && c[k] !== null && !seen.has(l)) { seen.add(l); cs.push(`${l} ${c[k]}`); }
  if (cs.length) out.push(cs.join(', ') + '.');
  if (Array.isArray(sc.links) && sc.links.length) out.push('Links: ' + sc.links.map((l: any) => `${l.type || '?'} ${String(l.url || l.href || '').replace(/^https?:\/\/(www\.)?/, '').slice(0, 50)}`).join('; ') + '.');
  return out.join(' ');
}
// Layer 31 = Guest Post 10, 32 = Guest Post 20, 33 = Guest Post 40, 34 = Guest Post 60: same engine, different predefined site list and ref prefix.
export const GUEST_LAYERS: Record<number, { sites: string[]; prefix: string }> = {
  31: { sites: GUEST_SITES, prefix: 'gp10' },
  32: { sites: GUEST_SITES_20, prefix: 'gp20' },
  33: { sites: GUEST_SITES_30, prefix: 'gp40' }, // Guest Post 30; the prefix stays gp40 (refs of the earlier customers)
  34: { sites: GUEST_SITES_60, prefix: 'gp60' },
};
// openinkhub.io is not a network WordPress site: its post goes through the direct website call (Publish on openinkhub.io), never through the network article API.
export const EXTERNAL_SITES = new Set(['https://openinkhub.io']);
const isExternal = (site: string) => EXTERNAL_SITES.has(site);
// The featured image goes to the website as WebP (up to 700 KB); another format is sent without a picture.
async function webpOf(url: string | null): Promise<string | null> {
  if (!url || !/^https:\/\//i.test(url)) return null;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) return null;
    const b = Buffer.from(await r.arrayBuffer());
    if (b.length > 700 * 1024 || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WEBP') return null;
    return b.toString('base64');
  } catch { return null; }
}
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
    @InjectRepository(Layer31Plan) private readonly plans: Repository<Layer31Plan>,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    @InjectRepository(Customer) private readonly customers: Repository<Customer>,
    private readonly network: NetworkService,
    private readonly netReports: NetworkReportsService,
    private readonly indexing: IndexStatusService,
    private readonly layers: LayersService,
    private readonly metrics: SiteMetricsService,
    private readonly web: WebsitePublishService,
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

  // Site number = position in the month's own rows (a month that already has work keeps the sites it had, see ensure).
  private async site(layer: number, no: number, p: Project): Promise<string> {
    const rows = await this.ensure(layer, p);
    if (!Number.isInteger(no) || no < 1 || no > rows.length) throw new BadRequestException(`Site number must be 1-${rows.length}.`);
    return rows[no - 1].site;
  }

  // The ten slots of a month exist as soon as the Layer is opened.
  async ensure(layer: number, project: Project): Promise<Layer31Post[]> {
    const { sites, prefix } = cfg(layer);
    const rows = await this.repo.find({ where: { projectId: project.id, layerNo: layer } });
    // A month keeps exactly the sites it has (nothing is added or removed), so published addresses are never lost when a site list changes.
    // A new month takes the sites of the customer's first month; a customer's first month takes the list its plan had when the customer joined
    // (customers created before 2027-01-01) or the current list.
    if (!rows.length) {
      let list = sites;
      const earlier = await this.repo.find({ where: { customerId: project.customerId, layerNo: layer }, order: { monthIndex: 'ASC' } });
      if (earlier.length) list = this.orderRows(layer, earlier.filter((r) => r.monthIndex === earlier[0].monthIndex)).map((r) => r.site);
      else {
        const c = await this.customers.findOne({ where: { id: project.customerId } });
        const planList = c?.servicePlan ? PLAN_GUEST_LISTS[c.servicePlan] : undefined; // Guest Post 5 has its own five sites
        if (planList) list = planList;
        else if (c?.createdAt && c.createdAt < LEGACY_BEFORE && LEGACY_GUEST_LISTS[layer]) list = LEGACY_GUEST_LISTS[layer];
      }
      const add = list.map((site) =>
        this.repo.create({ customerId: project.customerId, projectId: project.id, monthIndex: project.monthIndex, layerNo: layer, site, ref: `${prefix}-m${project.monthIndex}-${slug(site)}`, status: 'draft' }));
      if (add.length) rows.push(...(await this.repo.save(add)));
    }
    // The plan details also live in their own table: if a post lost them, they are put back from there (nothing the Admin uploaded is ever lost).
    const lost = rows.filter((r) => !r.sheet);
    if (lost.length) {
      const saved = await this.plans.find({ where: { projectId: project.id, layerNo: layer } });
      for (const r of lost) { const pl = saved.find((x) => x.site === r.site); if (pl) { r.sheet = sheetOf(pl); await this.repo.save(r); } }
    }
    return this.orderRows(layer, rows);
  }

  // Rows in the order of the list they belong to (the current list, or the customer's earlier list when that fits the rows better).
  private orderRows(layer: number, rows: Layer31Post[]): Layer31Post[] {
    const cands = [cfg(layer).sites, LEGACY_GUEST_LISTS[layer], ...(layer === 31 ? Object.values(PLAN_GUEST_LISTS) : [])].filter(Boolean) as string[][];
    let best = cands[0]; let hit = -1;
    for (const c of cands) { const n = rows.filter((r) => c.includes(r.site)).length; if (n > hit) { hit = n; best = c; } }
    const ix = (s: string) => { const i = best.indexOf(s); return i < 0 ? 9999 : i; };
    return rows.sort((a, b) => ix(a.site) - ix(b.site));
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
      no, site: r.site, name: siteName(r.site), ...this.metrics.brief(r.site), ref: r.ref, title: r.title, seoTitle: r.seoTitle, metaDescription: r.metaDescription,
      keyword: r.keyword, category: r.category, imageUrl: r.imageUrl, status: r.status, url: r.url, publishedAt: r.publishedAt,
      message: r.message, attempts: r.attempts, seoScore: r.seoScore, metrics: r.metrics, live: r.live, hasContent: !!(r.content && r.content.trim()),
      check: ((r.sheet as Record<string, unknown> | null)?.lastCheck as unknown) || null, audit: ((r.sheet as Record<string, unknown> | null)?.lastAudit as unknown) || null, review: reviewState(r.sheet), lastLive: ((r.sheet as Record<string, unknown> | null)?.lastLive as unknown) || null, liveDirty: !!(r.sheet as Record<string, unknown> | null)?.liveDirty, sheetReady: !!r.sheet, docFile: ((r.sheet as Record<string, unknown> | null)?.docFile as string) || null,
      ...(withBody ? { content: r.content || '' } : {}),
    };
  }

  // ---- Admin ----
  async view(layer: number, customerId: string, month?: string) {
    const p = await this.monthOf(customerId, month);
    const rows = await this.ensure(layer, p);
    const posts: any[] = rows.map((r, i) => this.shape(r, i + 1, false));
    // The site's own SEO audit of the published article (plugin 4.18.21+), collected by the Engine.
    try {
      const reps = await this.netReports.detailForRefs(rows.filter((r) => r.status === 'published').map((r) => r.ref));
      for (const p of posts) p.report = reps.get(`${p.ref}|${p.site}`) || null;
    } catch { /* the list works without it */ }
    // Google and Bing status of every published link (daily check by the Engine; display only).
    try {
      const idx = await this.indexing.forUrls(posts.map((x) => x.url));
      for (const q of posts) q.index = q.url ? this.indexing.briefFor(idx, q.url) : null;
    } catch { /* the list works without it */ }
    const audited = posts.filter((x) => x.report);
    const audit = {
      published: rows.filter((r) => r.status === 'published').length, audited: audited.length,
      avgScore: audited.length ? Math.round(audited.reduce((a, x) => a + x.report.score, 0) / audited.length) : null,
      withFailed: audited.filter((x) => x.report.failed > 0).length, withBroken: audited.filter((x) => x.report.brokenLinks > 0).length,
    };
    try {
      const pl = await this.plans.find({ where: { projectId: p.id, layerNo: layer } });
      for (const q of posts) { const x = pl.find((y) => y.site === q.site); q.plan = x ? planView(x) : null; }
    } catch { /* the list works without it */ }
    const published = rows.filter((r) => r.status === 'published').length;
    const scored = rows.filter((r) => !!(r.content && r.content.trim()));
    return {
      layer, month: p.monthCode, monthIndex: p.monthIndex, expected: rows.length, published,
      complete: rows.length > 0 && published === rows.length, passScore: PASS_SCORE, publishing: this.running.has(customerId + ':' + layer),
      avgScore: scored.length ? Math.round(scored.reduce((a, r) => a + r.seoScore, 0) / scored.length) : 0, audit, posts,
      internalReview: {
        article: { when: INTERNAL_REVIEW.article.when, items: reviewItems('article') },
        site: { when: INTERNAL_REVIEW.site.when, items: reviewItems('site').map((x) => ({ id: x.id, check: x.check, category: x.category })) },
        program: { when: INTERNAL_REVIEW.program.when, items: reviewItems('program').map((x) => ({ id: x.id, check: x.check, category: x.category })) },
      },
    };
  }

  async get(layer: number, customerId: string, month: string | undefined, no: number) {
    const p = await this.monthOf(customerId, month);
    const site = await this.site(layer, no, p);
    const row = (await this.ensure(layer, p)).find((r) => r.site === site)!;
    return this.shape(row, no, true);
  }

  async save(layer: number, customerId: string, month: string | undefined, no: number, body: any) {
    await this.mustBeSelected(layer, customerId);
    const p = await this.monthOf(customerId, month);
    const site = await this.site(layer, no, p);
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
    const site = await this.site(layer, no, p);
    const row = (await this.ensure(layer, p)).find((r) => r.site === site)!;
    return this.publishRow(layer, row, p, no, force);
  }

  private articleInput(row: Layer31Post, checkOnly = false, slug?: string): ArticleInput {
    const sh = (row.sheet || {}) as Record<string, any>;
    return {
      ...(slug ? { slug } : {}),
      ref: row.ref, title: row.title!, content: row.content!, status: 'publish', category: row.category || undefined,
      seo_title: row.seoTitle || undefined, meta_description: row.metaDescription || undefined, target_keyword_1: row.keyword!,
      featured_image_url: row.imageUrl || undefined, featured_image_alt: String(sh.docImageAlt || sh.imageAlt || '').slice(0, 150) || undefined,
      target_url: sh.targetUrl || undefined, // the exact Target Website Page address, so the site knows which link it is
      target_keyword_2: sh.secondary || undefined, answer_summary: sh.aeo || undefined, ...(checkOnly ? { check_only: true } : {}),
    };
  }

  // openinkhub.io: the same rules and the same GitHub commit as the admin page "Publish on openinkhub.io" (kind: guest post). The customer is the writer.
  private async guestInput(row: Layer31Post): Promise<GuestInput> {
    const c = await this.customers.findOne({ where: { id: row.customerId } });
    const prof = ((c?.profile || {}) as Record<string, unknown>);
    const sh = (row.sheet || {}) as Record<string, any>;
    const s = (k: string) => String(prof[k] ?? '').trim();
    const brand = s('brand_name') || s('legal_name') || String(c?.companyName || '');
    let url = String(c?.website || '').trim(); if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
    const t = `${row.category || ''} ${row.keyword || ''}`.toLowerCase();
    const topic = /\baeo\b|answer engine/.test(t) ? 'aeo' : /\bgeo\b|generative/.test(t) ? 'geo' : /\baio\b/.test(t) ? 'aio' : /gmb|google business|google maps/.test(t) ? 'gmb' : /backlink|link building/.test(t) ? 'backlinks' : /website develop|web develop/.test(t) ? 'website-development' : /whatsapp/.test(t) ? 'whatsapp-automation' : 'seo-services';
    return {
      existingUrl: row.url, slug: String(sh.slug || ''), title: row.title || '', description: row.metaDescription || '', keyphrase: row.keyword || '', topic,
      html: row.content || '', imageAlt: String(sh.docImageAlt || sh.imageAlt || row.keyword || '').slice(0, 140), image: await webpOf(row.imageUrl),
      writerName: s('author_name') || s('contact_name') || brand, writerSite: brand, writerUrl: url, writerBio: '',
      // paid and reviewed stay off (never set for the admin). "Writer agreed to publication" is on: the customer ordered this guest post (the admin's choice, 2027-01-01).
      paid: false, reviewed: false, agreed: true,
    };
  }

  // The answer in the shape the network call gives, so the publish code below is the same for every site.
  private async publishDirect(row: Layer31Post): Promise<any> {
    try {
      const out = await this.web.publishGuest(await this.guestInput(row), 'layer31');
      return { ok: true, url: out.url, message: 'Sent to openinkhub.io. The page appears there in a few minutes.', http: 200 };
    } catch (e: any) {
      const m = e?.response?.message;
      return { ok: false, message: String(Array.isArray(m) ? m.join(' ') : m || e?.message || 'openinkhub.io refused the post').slice(0, 500), http: Number(e?.status) || 400 };
    }
  }

  private basicProblems(row: Layer31Post): string[] {
    const problems: string[] = [];
    if (!row.title) problems.push('Title is required');
    if (!row.keyword) problems.push('Target keyword is required');
    if (!row.content || row.content.trim().length < 50) problems.push('Content (HTML) is required');
    // The guest site compares the link with the exact Target Website Page address (not only the website): a link to another page of the same website counts as an external link there.
    const tu = String(((row.sheet || {}) as Record<string, any>).targetUrl || '').trim();
    if (tu && row.content && !hasLinkTo(row.content, tu)) {
      const th = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };
      const found = [...row.content.matchAll(/<a\b[^>]*href="([^"]*)"/gi)].map((m) => m[1].replace(/&amp;/g, '&')).filter((u) => th(u) && th(u) === th(tu));
      problems.push(`The link to the customer's website must go to the planned Target Website Page ${tu}${found.length ? ` (the article links to ${found.join(', ')})` : ' (the article has no link to it)'}. Change the link in the article, or the Target Page in the sheet.`);
    }
    if (!row.imageUrl || !/^https:\/\/\S+$/i.test(row.imageUrl)) problems.push('Featured image is required: the guest sites reject an article without one. Put a picture inside the Word file (the first picture becomes the featured image) and upload the Word file again.');
    return problems;
  }

  // Internal review: a reviewer ticks the article items (or signs off the whole list). Publishing waits for it.
  async review(layer: number, customerId: string, month: string | undefined, no: number, body: { kpi?: string; ok?: boolean; all?: boolean; by?: string }) {
    await this.mustBeSelected(layer, customerId);
    const p = await this.monthOf(customerId, month);
    const site = await this.site(layer, no, p);
    const row = (await this.ensure(layer, p)).find((r) => r.site === site)!;
    if (!row.sheet) throw new BadRequestException('Upload the sheet and the Word file of this blog first.');
    row.sheet = applyReview(row.sheet as Record<string, unknown>, body || {});
    await this.repo.save(row);
    return reviewState(row.sheet);
  }

  // Pre-publish audit: every item of the Website Architecture audit list that can be measured before the article is live (same thresholds as the sites' own audit).
  async audit(layer: number, customerId: string, month: string | undefined, no: number): Promise<AuditResult> {
    await this.mustBeSelected(layer, customerId);
    const p = await this.monthOf(customerId, month);
    const site = await this.site(layer, no, p);
    const rows = await this.ensure(layer, p);
    const row = rows.find((r) => r.site === site)!;
    if (!row.content || row.content.trim().length < 50) throw new BadRequestException('Upload the Word file of this blog first: there is nothing to audit yet.');
    const sh = (row.sheet || {}) as Record<string, any>;
    const others = (await this.repo.find({ where: { customerId } })).filter((r) => r.id !== row.id && r.content).map((r) => ({ site: r.site, title: r.title || '', metaDescription: r.metaDescription || '', content: r.content || '', keyword: r.keyword, secondary: String(((r.sheet as Record<string, unknown> | null)?.secondary as string) || '') }));
    const input = {
      type: 'guest_post', slug: sh.slug, excerpt: sh.excerpt, nofollow: !!sh.nofollow, title: row.title || '', seoTitle: row.seoTitle, metaDescription: row.metaDescription, keyword: row.keyword, secondary: sh.secondary, content: row.content,
      targetHost: await this.host(customerId), targetUrl: sh.targetUrl, outboundUrl: sh.outboundUrl, sourceName: sh.sourceName, imageUrl: row.imageUrl,
      imageAlt: String(sh.docImageAlt || sh.imageAlt || ''), aeo: sh.aeo, faq: Array.isArray(sh.faq) ? sh.faq : [], wordTarget: Number(sh.wordTarget) || null, others,
    };
    const items = [...prePublishChecks(input), ...(await linkAndImageChecks(input))];
    const res = summarize(items);
    if (row.sheet) { row.sheet = { ...(row.sheet as Record<string, unknown>), lastAudit: res }; await this.repo.save(row); }
    return res;
  }

  // "Check with the guest site": the site screens the article (rules, score, counts) and keeps nothing. Needs plugin 4.18.21 on the site.
  async check(layer: number, customerId: string, month: string | undefined, no: number) {
    await this.mustBeSelected(layer, customerId);
    const p = await this.monthOf(customerId, month);
    const site = await this.site(layer, no, p);
    const row = (await this.ensure(layer, p)).find((r) => r.site === site)!;
    const problems = this.basicProblems(row);
    if (problems.length) throw new BadRequestException({ message: problems });
    if (isExternal(row.site)) {
      const pr = this.web.guestProblems(await this.guestInput(row));
      const last = { at: new Date().toISOString(), pass: !pr.length, text: (pr.length ? 'Would be rejected: ' + pr.join(' ') : 'Passed the openinkhub.io checks.').slice(0, 700), version: null as string | null, warning: null as string | null };
      if (row.sheet) { row.sheet = { ...(row.sheet as Record<string, unknown>), lastCheck: last }; await this.repo.save(row); }
      return { no, ...last };
    }
    let pass = false; let text = ''; let version: string | null = null;
    try {
      const r = await this.network.publishArticleToSite(row.customerId, this.articleInput(row, true), row.site);
      version = r.pluginVersion || (await this.network.siteVersion(row.site));
      pass = r.ok && r.status === 'checked';
      const sc = fmtScreening(r.screening);
      text = (pass ? 'Passed the guest site check. ' : 'Would be rejected: ') + (sc || r.message || `HTTP ${r.http}`);
      if (r.ok && r.status !== 'checked') text = `The site did not run the check (it answered "${r.status}"). Its plugin is probably older than ${MIN_PLUGIN}.`;
    } catch (e: any) {
      const msg = e?.response?.message; text = String(Array.isArray(msg) ? msg.join('; ') : msg || e.message || 'Failed');
    }
    const warning = version && olderThan(version, MIN_PLUGIN) ? `This site runs plugin ${version}; the check and the new fields need ${MIN_PLUGIN}.` : null;
    const last = { at: new Date().toISOString(), pass, text: text.slice(0, 700), version, warning };
    if (row.sheet) { row.sheet = { ...(row.sheet as Record<string, unknown>), lastCheck: last }; await this.repo.save(row); }
    return { no, ...last };
  }

  // "Update live post": the revised article goes to the guest site again with the SAME ref, which the site treats as an edit of the post already there
  // (title, text, meta, keywords, FAQ, link target and a changed picture are updated; the web address, slug and publish date stay). It is screened again
  // like a new article. Status, address and publish date of the row are never changed here, even when the site refuses the edit.
  async updateLive(layer: number, customerId: string, month: string | undefined, no: number, force = false, keepSlug = false) {
    await this.mustBeSelected(layer, customerId);
    const p = await this.monthOf(customerId, month);
    const site = await this.site(layer, no, p);
    const row = (await this.ensure(layer, p)).find((r) => r.site === site)!;
    if (row.status !== 'published') throw new BadRequestException(`Blog ${no} is not published yet: use Publish.`);
    const host = await this.host(row.customerId);
    const m = this.metricsOf(row, host);
    const problems = this.basicProblems(row);
    if (!force) { const rv = reviewState(row.sheet); if (!rv.complete) problems.push(`Internal review is not signed off (${rv.done} of ${rv.total} items). Open Audit > Internal review and sign it off, or update anyway.`); }
    if (!force && m.score < PASS_SCORE) problems.push(`SEO score ${m.score} is below ${PASS_SCORE}. Fix the checks marked red, or update anyway.`);
    // The sheet's slug (Slug column) moves the post to that address (the old one redirects). keepSlug: leave the address as it is.
    const want = keepSlug ? '' : String(((row.sheet || {}) as Record<string, any>).slug || '').trim().toLowerCase();
    const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(want) && want.length <= 200 ? want : '';
    if (!force && !isExternal(row.site)) {
      let v = await this.network.siteVersion(row.site);
      if (!v || olderThan(v, MIN_EDIT_PLUGIN)) v = await this.network.refreshSiteVersion(row.site); // the site may have been updated after the last "Check all sites"
      if (!v || olderThan(v, MIN_EDIT_PLUGIN)) problems.push(`This guest site ${v ? 'runs plugin ' + v : 'has not been checked yet'}; editing a live post and changing its address need ${MIN_EDIT_PLUGIN}. Run "Check all sites" (Profile > Account > Openink Network), or update anyway.`);
    }
    if (problems.length) throw new BadRequestException({ message: problems });
    row.metrics = m; row.seoScore = m.score;
    let ok = false; let text = ''; let moved: { oldUrl: string | null; newUrl: string | null } | null = null;
    try {
      const r: any = isExternal(row.site) ? await this.publishDirect(row) : await this.network.publishArticleToSite(row.customerId, this.articleInput(row, false, slug), row.site);
      ok = r.ok;
      const sc = fmtScreening(r.screening);
      moved = r.slugChange || null;
      text = ok ? ((r.message || 'The guest site updated the post.') + (moved?.newUrl ? ` New address: ${moved.newUrl}${moved.oldUrl ? ' (the old address redirects to it)' : ''}.` : '')) : (((r.message || `HTTP ${r.http}`).slice(0, 200)) + (sc ? ' ' + sc : '') + (r.keptPublished ? ' The published version stays online unchanged.' : '')).slice(0, 600);
      if (ok) {
        row.url = moved?.newUrl || row.url || r.url || null;
        if (row.url) { try { row.live = await checkLivePage(row.url, row.title!, host); } catch { /* informational only */ } }
      }
    } catch (e: any) {
      const msg = e?.response?.message; text = String(Array.isArray(msg) ? msg.join('; ') : msg || e.message || 'Failed').slice(0, 600);
    }
    const sheet = { ...((row.sheet || {}) as Record<string, unknown>), lastLive: { at: new Date().toISOString(), ok, text: text.slice(0, 600), ...(moved?.newUrl ? { oldUrl: moved.oldUrl, newUrl: moved.newUrl } : {}) } } as Record<string, unknown>;
    if (ok) sheet.liveDirty = false;
    row.sheet = sheet;
    await this.repo.save(row);
    return { no, ok, text, ...this.shape(row, no, false) };
  }

  async checkAll(layer: number, customerId: string, month?: string) {
    await this.mustBeSelected(layer, customerId);
    const p = await this.monthOf(customerId, month);
    const all = await this.ensure(layer, p);
    const rows = all.filter((r) => r.status !== 'published' && r.content && r.title && r.keyword && r.imageUrl);
    const out: any[] = [];
    for (const r of rows) {
      const no = all.indexOf(r) + 1;
      try { out.push(await this.check(layer, customerId, month, no)); } catch (e: any) { out.push({ no, pass: false, text: String(e?.response?.message?.join?.('; ') || e.message || 'Failed') }); }
    }
    return { checked: out.length, passed: out.filter((x) => x.pass).length, results: out };
  }

  private async publishRow(layer: number, row: Layer31Post, p: Project, no: number, force: boolean) {
    const host = await this.host(row.customerId);
    const m = this.metricsOf(row, host);
    row.metrics = m; row.seoScore = m.score;
    const problems = this.basicProblems(row);
    if (!force) { const rv = reviewState(row.sheet); if (!rv.complete) problems.push(`Internal review is not signed off (${rv.done} of ${rv.total} items). Open Audit > Internal review and sign it off, or publish anyway.`); }
    if (!force && m.score < PASS_SCORE) problems.push(`SEO score ${m.score} is below ${PASS_SCORE}. Fix the checks marked red, or publish anyway.`);
    if (problems.length) { row.status = 'error'; row.message = problems.join(' | ').slice(0, 600); await this.repo.save(row); throw new BadRequestException({ message: problems }); }
    row.attempts += 1;
    try {
      const r: any = isExternal(row.site) ? await this.publishDirect(row) : await this.network.publishArticleToSite(row.customerId, this.articleInput(row), row.site);
      if (r.ok) {
        row.status = 'published'; row.url = r.url || row.url; row.publishedAt = row.publishedAt || new Date(); row.message = r.message?.slice(0, 600) || null;
        if (row.url && !isExternal(row.site)) row.live = await checkLivePage(row.url, row.title!, host); // openinkhub.io needs a few minutes to build: "Re-check" later
      } else {
        row.status = 'error';
        const sc = fmtScreening(r.screening);
        let extra = '';
        if (!sc) {
          // An older site (before 4.18.21) gives no detail: keep what it said and what was sent.
          try {
            const b: Record<string, unknown> = { ...(r.body || {}) }; delete b.message; delete b.status;
            const safe = JSON.stringify(b, (k, v) => (/key|token|secret|signature|password|email/i.test(k) ? undefined : v));
            if (safe && safe !== '{}') extra += ` [site: ${safe.slice(0, 200)}]`;
          } catch { /* ignore */ }
          const html = row.content || '';
          const hrefs = [...html.matchAll(/<a\b[^>]*href="([^"]*)"/gi)].map((mm) => mm[1].replace(/^https?:\/\/(www\.)?/, '').slice(0, 60));
          extra += ` [sent: ${hrefs.length} link(s) ${hrefs.join(', ')}; ${(html.match(/<p>/gi) || []).length} paragraphs; ${m.words} words]`;
        }
        row.message = ((r.message || `HTTP ${r.http}`).slice(0, 200) + (sc ? ' ' + sc : extra)).slice(0, 600);
      }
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
    if (rows.length && done === rows.length) await this.layers.setByMonth(customerId, p.monthIndex, layer, 'done');
    else if (done > 0) await this.layers.markInProgress(customerId, p.monthIndex, layer);
  }

  // Sends every ready post (not yet published, score passes) one site after another in the background.
  async publishAll(layer: number, customerId: string, month?: string) {
    await this.mustBeSelected(layer, customerId);
    if (this.running.has(customerId + ':' + layer)) throw new BadRequestException('Publishing is already running for this customer.');
    const p = await this.monthOf(customerId, month);
    const all = await this.ensure(layer, p);
    const rows = all.filter((r) => r.status !== 'published' && r.content && r.title && r.keyword);
    if (!rows.length) throw new BadRequestException('No post is ready: each needs a title, keyword and content.');
    this.running.add(customerId + ':' + layer);
    void (async () => {
      try {
        for (const r of rows) {
          try { await this.publishRow(layer, r, p, all.indexOf(r) + 1, false); } catch (e: any) { this.log.warn(`${r.site}: ${e.message}`); }
        }
      } finally { this.running.delete(customerId + ':' + layer); }
    })();
    return { started: true, posts: rows.length };
  }

  async recheck(layer: number, customerId: string, month: string | undefined, no: number) {
    const p = await this.monthOf(customerId, month);
    const site = await this.site(layer, no, p);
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
    const allRows = await this.repo.find({ where: { projectId: p.id, layerNo: layer } });
    const rows = this.orderRows(layer, allRows).filter((r) => r.status === 'published' && r.url);
    const items = rows.map((r) => {
      const m = (r.metrics || {}) as Partial<SeoMetrics>;
      const lv = (r.live || {}) as any;
      return {
        date: r.publishedAt ? new Date(r.publishedAt).toISOString().slice(0, 10) : null, url: r.url, title: r.title,
        seoScore: r.seoScore, grade: m.grade || null, words: m.words ?? null, keyword: r.keyword, keywordDensity: m.keywordDensity ?? null,
        readingEase: m.readingEase ?? null, backlinkLive: lv.backlink ?? null, liveHttp: lv.http ?? null, ...this.metrics.brief(r.site),
      };
    });
    // Google and Bing status of each published link (display only).
    const idx = await this.indexing.forUrls(items.map((x) => x.url)).catch(() => new Map<string, IndexBrief>());
    const withIdx = items.map((x) => ({ ...x, index: this.indexing.briefFor(idx, x.url) }));
    const base = { layer, month: p.monthCode, published: items.length, expected: allRows.length || cfg(layer).sites.length, complete: allRows.length > 0 && items.length === allRows.length, items: withIdx };
    if (!items.length) return base;
    const dash = (n: number | null | undefined) => (n === null || n === undefined ? '-' : String(n));
    const tick = (v: boolean | null) => (v === true ? 'Yes' : v === false ? 'No' : '—');
    // The site's own SEO audit of each published article (plugin 4.18.21+).
    const reps = await this.netReports.detailForRefs(rows.map((r) => r.ref)).catch(() => new Map<string, any>());
    const rep = (i: number) => reps.get(`${rows[i].ref}|${rows[i].site}`) as { score: number; band: string; failed: number; brokenLinks: number; counts: Record<string, number>; checks: { label: string; status: string }[] } | undefined;
    const bandWord = (b: string) => (b === 'pass' ? 'Good' : b === 'warn' ? 'Needs work' : b === 'fail' ? 'Poor' : b ? b.charAt(0).toUpperCase() + b.slice(1) : '');
    const audits = rows.map((_, i) => rep(i));
    // The customer sees the published link, not the name of the blog site (the site column was removed from the customer panel).
    const body = items.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.date || '')}</td>` +
      `<td><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.url)}</a></td><td>${dash(x.da)}</td><td>${dash(x.pa)}</td><td>${dash(x.ss)}</td><td><b>${x.seoScore}</b>/100${x.grade ? ' (' + x.grade + ')' : ''}</td>` +
      `<td>${x.words ?? ''}</td><td>${x.keywordDensity != null ? x.keywordDensity + '%' : ''}</td><td>${x.readingEase ?? ''}</td><td>${tick(x.backlinkLive)}</td>` + indexCellsHtml(withIdx[i].index) +
      (audits[i] ? `<td><b>${audits[i]!.score}</b>/100${audits[i]!.band ? ' · ' + esc(bandWord(audits[i]!.band)) : ''}</td>` : '<td><small>Pending</small></td>') + '</tr>').join('');
    const auditList = items.map((x, i) => {
      const a = audits[i]; if (!a) return '';
      const todo = a.checks.filter((c) => c.status === 'fail' || c.status === 'warn');
      return `<tr><td>${i + 1}</td><td>${esc(x.title || '')}</td><td>${dash(x.da)}</td><td>${dash(x.pa)}</td><td>${dash(x.ss)}</td><td><b>${a.score}</b>/100</td><td>${a.counts?.pass ?? ''}</td><td>${a.counts?.warn ?? ''}</td><td>${a.counts?.fail ?? ''}</td><td>${a.brokenLinks || 0}</td>` + indexCellsHtml(withIdx[i].index) +
        `<td>${todo.length ? todo.slice(0, 8).map((c) => esc(c.label)).join(', ') + (todo.length > 8 ? ' …' : '') : 'Nothing to fix'}</td></tr>`;
    }).join('');
    const auditHtml = auditList ? `<h4>SEO audit report</h4><p><small>Each published article is audited by the site it is published on. Checks marked “To improve” are suggestions, not errors.</small></p>` +
      `<table class="widefat striped"><thead><tr><th>#</th><th>Article</th><th>DA</th><th>PA</th><th>SS</th><th>Score</th><th>Passed</th><th>Warnings</th><th>Failed</th><th>Broken links</th>${INDEX_HEAD_HTML}<th>To improve</th></tr></thead><tbody>${auditList}</tbody></table>` : '';
    return { ...base, html: `<table class="widefat striped"><thead><tr><th>#</th><th>Date</th><th>Published URL</th><th>DA</th><th>PA</th><th>SS</th><th>SEO score</th><th>Words</th><th>Keyword density</th><th>Readability</th><th>Backlink live</th>${INDEX_HEAD_HTML}<th>Site audit</th></tr></thead><tbody>${body}</tbody></table>${auditHtml}` };
  }
}
