import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Project } from '../projects/project.entity';
import { Customer } from '../customers/customer.entity';
import { WebsitePage } from '../page-images/website-page.entity';
import { todayInTz } from '../projects/month-cycle';
import { SiteMetricsService } from '../network/site-metrics.service';
import { IndexStatusService } from '../network/index-status.service';
import type { IndexBrief } from '../network/index-status';
import { LayersService } from './layers.service';
import { WpLayerCopyService } from './wp-layer-copy.service';
import { ConsolidatedRecord } from './consolidation.entities';
import { Layer11Master, Layer12State, Layer14Row } from './layer12.entities';
import { ClusterArticle, ClusterPageRow } from './layer15.entities';
import { ArticleDraft, CLUSTER, ClusterInput, PoolItem, checkPlan, norm, planCluster } from './cluster.plan';
import { checkMapping, checkSiteLists, plannedUrl, siteFor } from './cluster.sites';

// Layers 15, 16, 17 - Topical Blog Intent cluster. The Admin picks 6 target pages; the Engine plans 930 articles with the complete writing
// brief (keyword mapping + template/meta algorithm, local - no API call): Layer 15 = 30 website blogs, Layer 16 = 180 Tier 1, Layer 17 = 180 Tier 2 + 540 Tier 3.
// Layers 18, 19, 20 are the platform mapping of the same articles: Tier 1 (180), Tier 2 (180), Tier 3 (540) -> the site that publishes each one.
export const L15_LAYERS = [15, 16, 17];
export const L18_LAYERS = [18, 19, 20];
export const L15_EXPECTED: Record<number, number> = { 15: 30, 16: 180, 17: 720, 18: 180, 19: 180, 20: 540 };
export const L15_NAMES: Record<number, string> = { 15: 'Website Blog Cluster Plan', 16: 'Tier 1 Mapping', 17: 'Tier 2 and Tier 3 Mapping', 18: 'Tier 1 Platform Mapping', 19: 'Tier 2 Platform Mapping', 20: 'Tier 3 Platform Mapping' };
// Layers 18-20 read the cluster by tier (the stored articles carry layerNo 15-17).
const TIER_OF_LAYER: Record<number, number> = { 18: 1, 19: 2, 20: 3 };
const where = (projectId: string, layerNo: number) => (TIER_OF_LAYER[layerNo] ? { projectId, tier: TIER_OF_LAYER[layerNo] } : { projectId, layerNo });
// Consolidated blocks (Layers 4-10) -> article fields. Layers 11-14 supply the keyword pool (h2).
const BLOCKS: Array<{ key: 'l4' | 'h3' | 'h4' | 'paa' | 'similar' | 'faq' | 'quora'; block: string; tag: string }> = [
  { key: 'l4', block: 'L4', tag: 'L4' }, { key: 'h3', block: 'L5', tag: '11-B' }, { key: 'h4', block: 'L6', tag: '11-C' }, { key: 'paa', block: 'L7', tag: '11-D' },
  { key: 'similar', block: 'L8', tag: '11-E' }, { key: 'faq', block: 'L9', tag: '11-F' }, { key: 'quora', block: 'L10', tag: '11-G' },
];

@Injectable()
export class Layer15Service implements OnModuleInit {
  private readonly log = new Logger('Layer15');
  private readonly chain = new Map<string, Promise<unknown>>();

  constructor(
    @InjectRepository(ClusterArticle) private readonly ar: Repository<ClusterArticle>,
    @InjectRepository(ClusterPageRow) private readonly pr: Repository<ClusterPageRow>,
    @InjectRepository(WebsitePage) private readonly wp: Repository<WebsitePage>,
    @InjectRepository(Customer) private readonly customers: Repository<Customer>,
    @InjectRepository(Layer14Row) private readonly fr: Repository<Layer14Row>,
    @InjectRepository(Layer11Master) private readonly mr: Repository<Layer11Master>,
    @InjectRepository(ConsolidatedRecord) private readonly cr: Repository<ConsolidatedRecord>,
    @InjectRepository(Layer12State) private readonly sr: Repository<Layer12State>,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    private readonly layers: LayersService,
    private readonly copies: WpLayerCopyService,
    private readonly metrics: SiteMetricsService,
    private readonly indexing: IndexStatusService,
  ) {}

  onModuleInit() {
    this.layers.onDone(async (customerId, monthIndex, layerNo) => {
      if (layerNo !== 14) return;
      const project = await this.projects.findOne({ where: { customerId, monthIndex } });
      if (project) await this.finish(project);
    });
  }

  async monthOf(customerId: string, month?: string): Promise<Project> {
    if (month) {
      const idx = parseInt(String(month).replace(/^m/i, ''), 10);
      if (isNaN(idx)) throw new BadRequestException('month is required, e.g. M3.');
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

  // ---- Admin: the 6 target pages ----
  async pages(customerId: string, month?: string) {
    const project = await this.monthOf(customerId, month);
    const [all, picked] = await Promise.all([this.wp.find({ where: { customerId }, order: { pageUrl: 'ASC' } }), this.pr.find({ where: { projectId: project.id }, order: { slot: 'ASC' } })]);
    const slotOf = new Map(picked.map((p) => [p.websitePageId, p.slot]));
    return {
      month: project.monthCode, required: CLUSTER.pages,
      picked: picked.map((p) => ({ slot: p.slot, websitePageId: p.websitePageId, pageUrl: p.pageUrl, pageName: p.pageName, h1: p.h1, primaryKeyword: p.primaryKeyword })),
      pages: all.map((p) => ({ id: p.id, pageUrl: p.pageUrl, pageName: p.pageName, h1: p.h1Keyword, slot: slotOf.get(p.id) || null })),
    };
  }

  async pickPages(customerId: string, month: string | undefined, pageIds: string[]) {
    const project = await this.monthOf(customerId, month);
    const ids = Array.isArray(pageIds) ? pageIds.map(String) : [];
    if (ids.length !== CLUSTER.pages || new Set(ids).size !== CLUSTER.pages) throw new BadRequestException(`Pick exactly ${CLUSTER.pages} different pages.`);
    const found = await this.wp.find({ where: { id: In(ids), customerId } });
    if (found.length !== CLUSTER.pages) throw new BadRequestException('One or more pages do not belong to this customer. Fetch the customer pages first.');
    const byId = new Map(found.map((p) => [p.id, p]));
    await this.pr.delete({ projectId: project.id });
    await this.pr.save(ids.map((id, i) => {
      const p = byId.get(id)!;
      return this.pr.create({ customerId, projectId: project.id, monthIndex: project.monthIndex, slot: i + 1, websitePageId: id, pageUrl: p.pageUrl, pageName: p.pageName, h1: p.h1Keyword, primaryKeyword: null });
    }));
    if (await this.fr.count({ where: { projectId: project.id } })) return this.rebuild(customerId, project.monthCode);
    return { ...(await this.summary(customerId, project.monthCode)), note: 'Pages saved. The cluster is built once Layer 14 exists.' };
  }

  // ---- build ----
  // The pools of Layers 4-14. Keyword pool = Layer 14 first, ordered by rank AND opportunity score (sum of the two positions, rank breaks ties),
  // then the rest of the Layer 11-13 master keywords by rank. Blocks L4..L10 come in their consolidated (weighted) order.
  private async poolsOf(project: Project) {
    const [l14, master, cons] = await Promise.all([
      this.fr.find({ where: { projectId: project.id }, order: { rank: 'ASC' } }),
      this.mr.find({ where: { projectId: project.id }, order: { rank: 'ASC' } }),
      this.cr.find({ where: { projectId: project.id }, order: { rank: 'ASC' } }),
    ]);
    const byOpp = [...l14].sort((a, b) => (b.opportunity || 0) - (a.opportunity || 0) || a.rank - b.rank);
    const oppPos = new Map(byOpp.map((r, i) => [r.id, i]));
    const keywords: PoolItem[] = l14.map((r, i) => ({ text: r.keyword, rank: r.rank, tag: r.hierarchy, prio: i + (oppPos.get(r.id) ?? i) + i / 1000 }));
    const inL14 = new Set(l14.map((r) => norm(r.keyword)));
    master.filter((m) => !inL14.has(norm(m.keyword))).forEach((m, i) => keywords.push({ text: m.keyword, rank: m.rank, tag: 'M', prio: 100000 + i }));
    const pools: Record<string, PoolItem[]> = {};
    for (const b of BLOCKS) pools[b.key] = cons.filter((c) => c.block === b.block).map((c) => ({ text: c.record, rank: c.rank }));
    return { l14: keywords, pools: pools as unknown as ClusterInput['pools'] };
  }

  // Layers 4-14 coverage: how many items of every pool appear in at least one article (the plan must use every item at least once).
  async coverage(project: Project, rows: ClusterArticle[]) {
    const { l14, pools } = await this.poolsOf(project);
    const uniq = (xs: PoolItem[]) => new Set(xs.map((x) => norm(x.text)).filter(Boolean));
    const used = (f: (r: ClusterArticle) => Array<string | null>) => { const u = new Set<string>(); for (const r of rows) for (const v of f(r)) if (v) u.add(norm(v)); return u; };
    const spec: Array<[string, Set<string>, Set<string>]> = [
      ['L14', uniq(l14), used((r) => [r.h1, r.h2, r.primaryKeyword])],
      ['L4', uniq(pools.l4 || []), used((r) => [r.aiKeyword])],
      ['11-B', uniq(pools.h3), used((r) => [r.h3])], ['11-C', uniq(pools.h4), used((r) => [r.h4])], ['11-D', uniq(pools.paa), used((r) => [r.paa])],
      ['11-E', uniq(pools.similar), used((r) => [r.similar])], ['11-F', uniq(pools.faq), used((r) => [r.faq])], ['11-G', uniq(pools.quora), used((r) => [r.quora])],
    ];
    const out: Record<string, { total: number; used: number }> = {};
    for (const [k, all, u] of spec) { let n = 0; for (const x of all) if (u.has(x)) n++; out[k] = { total: all.size, used: n }; }
    return out;
  }

  private nextMonthStart(project: Project): string {
    const end = project.monthEndDate || todayInTz();
    return new Date(Date.parse(end.slice(0, 10) + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
  }

  // Replaces the month's 930 articles from the picked pages, Layer 14 and the consolidated blocks. Serialised per month.
  build(project: Project): Promise<number> {
    const run = (this.chain.get(project.id) || Promise.resolve()).catch(() => undefined).then(async () => {
      const picks = await this.pr.find({ where: { projectId: project.id }, order: { slot: 'ASC' } });
      if (picks.length !== CLUSTER.pages) return 0;
      const { l14, pools } = await this.poolsOf(project);
      if (!l14.length) return 0;
      const customer = await this.customers.findOne({ where: { id: project.customerId } });
      const plan = planCluster({
        brand: customer?.companyName || '', industry: customer?.industry, nextMonthStart: this.nextMonthStart(project),
        pages: picks.map((p) => ({ id: p.websitePageId, url: p.pageUrl, name: p.pageName, h1: p.h1 })), l14, pools,
      });
      for (const p of picks) { const b = plan.articles.find((a) => a.tier === 0 && a.pageSlot === p.slot && a.articleInPage === 1); p.primaryKeyword = b?.h1 || null; }
      await this.pr.save(picks);
      await this.ar.delete({ projectId: project.id });
      const rows = plan.articles.map((a) => this.toRow(project, a));
      for (let i = 0; i < rows.length; i += 100) await this.ar.save(rows.slice(i, i + 100));
      return rows.length;
    });
    this.chain.set(project.id, run);
    return run;
  }

  private toRow(project: Project, a: ArticleDraft): ClusterArticle {
    const site = siteFor(a.tier, a.siteNo, a.subSite);
    return this.ar.create({
      customerId: project.customerId, projectId: project.id, monthIndex: project.monthIndex, layerNo: a.layerNo, tier: a.tier, code: a.code, seq: a.seq, blogNo: a.blogNo, pageSlot: a.pageSlot,
      articleInPage: a.articleInPage, siteNo: a.siteNo, subSite: a.subSite, articleNo: a.articleNo, parentCode: a.parentCode, targetPageUrl: a.targetPageUrl,
      h1: a.h1, h2: a.h2, h3: a.h3, h4: a.h4, paa: a.paa, similar: a.similar, faq: a.faq, quora: a.quora, aiKeyword: a.aiKeyword, primaryKeyword: a.primaryKeyword, hierarchy: a.hierarchy,
      secondaryKeywords: a.secondaryKeywords, sources: a.sources, role: a.role, title: a.title, slug: a.slug, metaTitle: a.metaTitle, metaDescription: a.metaDescription, metaTags: a.metaTags,
      intentType: a.intentType, journeyStage: a.journeyStage, objective: a.objective, angle: a.angle, audience: a.audience, tone: a.tone, intro: a.intro, outline: a.outline,
      wordTarget: a.wordTarget, placementRules: a.placementRules, linkPlan: a.linkPlan, anchorText: a.anchorText, cta: a.cta, schemaType: a.schemaType, imageBrief: a.imageBrief,
      avoid: a.avoid, publishDate: a.publishDate, platform: site?.name || null, siteUrl: site?.url || null, publishedUrl: null, status: 'planned', generatedBy: 'template',
    });
  }

  // Build, then mark Layers 15, 16 and 17 done once Layer 12 is complete (a partial month is built for the admin only).
  async finish(project: Project) {
    try {
      const n = await this.build(project);
      if (!n) { this.log.log(`Layers 15-17 for ${project.monthCode}: waiting for the Admin to pick ${CLUSTER.pages} target pages`); return; }
      this.log.log(`Layers 15-20 built for ${project.monthCode}: ${n} article(s)`);
      if (n === CLUSTER.total && (await this.l12Complete(project.id))) for (const l of [...L15_LAYERS, ...L18_LAYERS]) await this.layers.setByMonth(project.customerId, project.monthIndex, l, 'done');
    } catch (err) {
      this.log.error('Layers 15-17: ' + (err instanceof Error ? err.message : err));
    }
  }

  // Safety net (automation tick): months with Layer 14 rows and 6 picked pages but no articles yet.
  async sweep(): Promise<number> {
    const rows = await this.pr.createQueryBuilder('x').select('x.projectId', 'projectId').groupBy('x.projectId').having('COUNT(*) = :n', { n: CLUSTER.pages }).getRawMany();
    let built = 0;
    for (const d of rows) {
      if (await this.ar.count({ where: { projectId: d.projectId } })) continue;
      if (!(await this.fr.count({ where: { projectId: d.projectId } }))) continue;
      const project = await this.projects.findOne({ where: { id: d.projectId } });
      if (!project) continue;
      await this.finish(project);
      built++;
    }
    return built;
  }

  private async l12Complete(projectId: string): Promise<boolean> {
    return (await this.sr.findOne({ where: { projectId } }))?.status === 'complete';
  }

  async rebuild(customerId: string, month: string) {
    const project = await this.monthOf(customerId, month);
    if (!(await this.fr.count({ where: { projectId: project.id } }))) throw new BadRequestException('Layer 14 must be built before Layers 15-17.');
    if ((await this.pr.count({ where: { projectId: project.id } })) !== CLUSTER.pages) throw new BadRequestException(`Pick ${CLUSTER.pages} target pages first.`);
    if (await this.l12Complete(project.id)) await this.finish(project);
    else await this.build(project);
    return this.summary(customerId, project.monthCode);
  }

  // ---- reads ----
  private async checksOf(rows: ClusterArticle[]) {
    if (rows.length !== CLUSTER.total) return null;
    return checkPlan(rows as unknown as ArticleDraft[]);
  }

  // Admin: one Layer's articles with the complete brief, plus the picked pages and the plan checks.
  async view(customerId: string, month: string | undefined, layerNo: number) {
    const project = await this.monthOf(customerId, month);
    const [rows, all, picks, l12, l14] = await Promise.all([
      this.ar.find({ where: where(project.id, layerNo), order: { seq: 'ASC' } }),
      this.ar.count({ where: { projectId: project.id } }),
      this.pr.find({ where: { projectId: project.id }, order: { slot: 'ASC' } }),
      this.l12Complete(project.id),
      this.fr.count({ where: { projectId: project.id } }),
    ]);
    const copy = await this.copies.get(customerId, project.monthCode, layerNo);
    // A month copied from the WP plugin (e.g. M0) is shown as it is: nothing to pick, nothing to rebuild.
    const copied = !rows.length && !!copy;
    const expected = copied ? copy!.expected : L15_EXPECTED[layerNo];
    const full = all === CLUSTER.total ? await this.ar.find({ where: { projectId: project.id } }) : null;
    const checks = full ? await this.checksOf(full) : null;
    const coverage = full && layerNo <= 17 ? await this.coverage(project, full) : null;
    const mapping = full && layerNo >= 18 ? checkMapping(full) : null;
    const listProblems = layerNo >= 18 ? checkSiteLists() : [];
    // Google and Bing status of each published article link (daily check by the Engine; display only).
    const idx = await this.indexing.forUrls(rows.map((r) => r.publishedUrl)).catch(() => new Map<string, IndexBrief>());
    return {
      layer: layerNo, month: project.monthCode, total: copied ? copy!.rowCount : rows.length, expected, copied, complete: (copied ? copy!.rowCount : rows.length) === expected && l12, layer14Complete: l12, hasLayer14: l14 > 0,
      needsPages: !copied && picks.length !== CLUSTER.pages,
      pages: picks.map((p) => ({ slot: p.slot, pageUrl: p.pageUrl, pageName: p.pageName, primaryKeyword: p.primaryKeyword })),
      mapping: mapping ? { ok: mapping.ok && !listProblems.length, counts: mapping.counts, problems: [...listProblems, ...mapping.problems] } : null,
      checks: layerNo >= 18 ? null : checks ? { ok: checks.ok && !Object.values(coverage || {}).some((c) => c.used < c.total), counts: checks.counts, reuse: checks.reuse, coverage, problems: [...checks.problems, ...Object.entries(coverage || {}).filter(([, c]) => c.used < c.total).map(([k, c]) => `coverage ${k}: ${c.total - c.used} of ${c.total} items never used`)] } : null,
      records: rows.map((r) => ({ ...this.recordOf(r), index: r.publishedUrl ? this.indexing.briefFor(idx, r.publishedUrl) : null })),
      // Layers 15-17 copied as they are from the WP plugin (shown while the Engine's own cluster is not built for the month).
      copy,
    };
  }

  // The site the parent article lives on (Tier 1 -> the customer's website blog).
  private parentSite(r: ClusterArticle): { name: string; url: string } | null {
    const m = /^T([12])-S(\d+)/.exec(r.parentCode || '');
    const s = m ? siteFor(parseInt(m[1], 10), parseInt(m[2], 10)) : null;
    return s ? { name: s.name, url: s.url } : r.parentCode ? { name: `Website blog ${r.parentCode}`, url: r.targetPageUrl } : null;
  }

  private recordOf(r: ClusterArticle) {
    const site = siteFor(r.tier, r.siteNo, r.subSite);
    const parent = this.parentSite(r);
    return {
      platform: site?.name ?? r.platform, siteUrl: site?.url ?? r.siteUrl, ...this.metrics.brief(site?.url ?? r.siteUrl), siteKind: site?.kind || null, plannedUrl: plannedUrl(site, r.slug), parentPlatform: parent?.name || null, parentSiteUrl: parent?.url || null,
      code: r.code, tier: r.tier, blogNo: r.blogNo, pageSlot: r.pageSlot, articleInPage: r.articleInPage, siteNo: r.siteNo, subSite: r.subSite, articleNo: r.articleNo, parentCode: r.parentCode,
      targetPageUrl: r.targetPageUrl, h1: r.h1, h2: r.h2, h3: r.h3, h4: r.h4, paa: r.paa, similar: r.similar, faq: r.faq, quora: r.quora, aiKeyword: r.aiKeyword, primaryKeyword: r.primaryKeyword, hierarchy: r.hierarchy,
      secondaryKeywords: r.secondaryKeywords, role: r.role, title: r.title, slug: r.slug, metaTitle: r.metaTitle, metaDescription: r.metaDescription, metaTags: r.metaTags,
      intentType: r.intentType, journeyStage: r.journeyStage, objective: r.objective, angle: r.angle, audience: r.audience, tone: r.tone, intro: r.intro, outline: r.outline,
      wordTarget: r.wordTarget, placementRules: r.placementRules, linkPlan: r.linkPlan, anchorText: r.anchorText, cta: r.cta, schemaType: r.schemaType, imageBrief: r.imageBrief, avoid: r.avoid,
      publishDate: r.publishDate, publishedUrl: r.publishedUrl, status: r.status, generatedBy: r.generatedBy,
    };
  }

  async summary(customerId: string, month?: string) {
    const project = await this.monthOf(customerId, month);
    const out: Record<string, number> = {};
    for (const l of [...L15_LAYERS, ...L18_LAYERS]) out['layer' + l] = await this.ar.count({ where: where(project.id, l) });
    out.pages = await this.pr.count({ where: { projectId: project.id } });
    return { month: project.monthCode, ...out };
  }

  async customerTable(customerId: string, month: string | undefined, layerNo: number) {
    const expected = L15_EXPECTED[layerNo];
    const project = await this.monthOf(customerId, month).catch(() => null);
    if (!project) return { layer: layerNo, complete: false, month: null, total: 0, expected, html: '', platforms: [] };
    const [rows, l12] = await Promise.all([this.ar.find({ where: where(project.id, layerNo), order: { seq: 'ASC' } }), this.l12Complete(project.id)]);
    if (!rows.length && (await this.copies.has(customerId, project.monthCode, layerNo))) return this.copies.customerTable(customerId, project.monthCode, layerNo);
    const complete = rows.length === expected && l12;
    return { layer: layerNo, complete, month: project.monthCode, total: rows.length, expected, html: complete ? (layerNo >= 18 ? renderPlatformHtml(layerNo, rows, (u) => this.metrics.cells(u)) : renderClusterHtml(layerNo, rows)) : '', platforms: [] };
  }

  async removeByCustomer(customerId: string) {
    await this.ar.delete({ customerId });
    await this.pr.delete({ customerId });
    await this.copies.removeByCustomer(customerId);
  }
}

const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
const dash = (s: unknown): string => (s === null || s === undefined || s === '' ? '—' : esc(s));
const outlineText = (o: ClusterArticle['outline']): string => (o || []).map((x) => (x.level === 2 ? 'H2: ' : '  H3: ') + x.text).join('\n');

// Customer grid: the keyword mapping and the complete writing brief of every article in the Layer.
export function renderClusterHtml(layerNo: number, rows: ClusterArticle[]): string {
  const blog = layerNo === 15;
  const head = blog
    ? ['Blog', 'Target Page', 'Role', 'Primary Keyword', 'H1', 'H2', 'H3', 'H4', 'PAA', 'Similar Product / Service', 'FAQ', 'Quora']
    : ['ID', 'Site', 'Article', 'Links To', 'Anchor Text', 'Target Page', 'Role', 'Supporting Keyword'];
  const tail = ['Title', 'Meta Title', 'Meta Description', 'Meta Tags', 'Intent', 'Journey Stage', 'Angle', 'Introduction', 'Outline', 'Word Target', 'Call To Action', 'Publish Date'];
  const cells = (r: ClusterArticle): unknown[] => (blog
    ? ([r.code, r.targetPageUrl, r.role, r.primaryKeyword, r.h1, r.h2, r.h3, r.h4, r.paa, r.similar, r.faq, r.quora] as unknown[])
    : ([r.code, r.tier === 3 ? `Tier 3 · site ${r.siteNo} (B${r.subSite})` : `Tier ${r.tier} · site ${r.siteNo}`, `A${r.articleNo}`, r.parentCode, r.anchorText, r.targetPageUrl, r.role, r.primaryKeyword] as unknown[]))
    .concat([r.title, r.metaTitle, r.metaDescription, r.metaTags, r.intentType, r.journeyStage, r.angle, r.intro, outlineText(r.outline), r.wordTarget, r.cta, r.publishDate]);
  const body = rows.map((r) => '<tr>' + cells(r).map((c, i) => (i === 0 ? `<td><b>${esc(c)}</b></td>` : `<td${typeof c === 'string' && c.includes('\n') ? ' style="white-space:pre-line"' : ''}>${dash(c)}</td>`)).join('') + '</tr>').join('');
  return `<table class="kp21-l11 kp21-l${layerNo}"><thead><tr>${[...head, ...tail].map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>`;
}

// Layers 18-20 customer grid: which site publishes each article, what it links to and when.
export function renderPlatformHtml(layerNo: number, rows: ClusterArticle[], metrics?: (siteUrl: string | null) => { da: string; pa: string; ss: string }): string {
  const tier3 = layerNo === 20;
  const head = ['ID', 'Publishing Site', 'Site URL', metrics ? 'DA' : null, metrics ? 'PA' : null, metrics ? 'SS' : null, tier3 ? 'Sub-site' : null, 'Article', 'Links To', 'Links To (site)', 'Anchor Text', 'Target Page', 'Primary Keyword', 'Title', 'Slug', 'Planned URL', 'Publish Date', 'Status'].filter((h): h is string => !!h);
  const body = rows.map((r) => {
    const site = siteFor(r.tier, r.siteNo, r.subSite);
    const m = /^T([12])-S(\d+)/.exec(r.parentCode || '');
    const ps = m ? siteFor(parseInt(m[1], 10), parseInt(m[2], 10)) : null;
    const cells: unknown[] = [r.code, site?.name ?? r.platform, site?.url ?? r.siteUrl];
    if (metrics) { const x = metrics(site?.url ?? r.siteUrl); cells.push(x.da, x.pa, x.ss); }
    if (tier3) cells.push(`B${r.subSite}`);
    cells.push(`A${r.articleNo}`, r.parentCode, ps ? ps.name : `Website blog ${r.parentCode || ''}`, r.anchorText, r.targetPageUrl, r.primaryKeyword, r.title, r.slug, plannedUrl(site, r.slug), r.publishDate, r.status);
    return '<tr>' + cells.map((c, i) => (i === 0 ? `<td><b>${esc(c)}</b></td>` : `<td>${dash(c)}</td>`)).join('') + '</tr>';
  }).join('');
  return `<table class="kp21-l11 kp21-l${layerNo}"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>`;
}
