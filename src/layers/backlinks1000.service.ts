import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Customer } from '../customers/customer.entity';
import { validateLightProfile } from '../customers/profile-required';
import { LayersService } from './layers.service';
import { Layer31Service } from './layer31.service';
import { LAYER_REGISTRY } from './layers.registry';
import { Bl1000Slot } from './backlinks1000.entity';
import { backlinksPlanOf } from '../portal/service-plans';
import { B1000_SITE_TOTAL, B1000Slot, B1000Variant, V1000, blogsOfTier, checkSlots, daysOf, layerLabel, pairProblems, planSlots, variantBlogs, variantOfPlan } from './backlinks1000';
import { checkB1000Sites, siteOf, B1000_SITES } from './b1000-sites';
import { SiteMetricsService } from '../network/site-metrics.service';
import { IndexStatusService } from '../network/index-status.service';
import type { IndexBrief } from '../network/index-status';
import { onOnboardingComplete } from '../onboarding/completion-hooks';

const list = (v: unknown): string[] => (Array.isArray(v) ? v : []).map((x) => String(x ?? '').trim()).filter(Boolean);
const asPlan = (r: Bl1000Slot): B1000Slot => ({
  blogNo: r.blogNo, kind: r.kind as 'tier' | 'master', tier: r.tier, layerNo: r.layerNo, day: r.day, line: r.line, siteNo: r.siteNo, wordTarget: r.wordTarget,
  keywordRole: r.keywordRole, targetKind: r.targetKind as 'customer_page' | 'upper_tier', outbound: r.outbound as 'authority' | 'website', parentNo: r.parentNo,
});

// Backlinks 1000 / 750 / 500 / 250 (Layers 37-55), admin side. This part is the Plan Layer: the plan of the month = the Topical Authority Cluster Template (which blog goes on which
// site, line, Layer and day, with its word target and the blog it links to) and the plan check. Writing, uploading, auditing and publishing the Word files comes next.
@Injectable()
export class Backlinks1000Service {
  constructor(
    @InjectRepository(Bl1000Slot) private readonly repo: Repository<Bl1000Slot>,
    @InjectRepository(Customer) private readonly customers: Repository<Customer>,
    private readonly layers: LayersService,
    private readonly gp: Layer31Service,
    private readonly metrics: SiteMetricsService,
    private readonly indexing: IndexStatusService,
  ) {
    // Onboarding complete (customer or admin) on a Backlinks plan (1000 / 750 / 500 / 250): the plan of the month is made at once (Day 1), no admin click needed.
    onOnboardingComplete('backlinks1000-plan', async (customerId) => {
      const c = await this.customers.findOne({ where: { id: customerId } });
      if (!c || !variantOfPlan(backlinksPlanOf(c))) return;
      await this.generate(customerId);
    });
  }

  private async customer(customerId: string): Promise<Customer> {
    const c = await this.customers.findOne({ where: { id: customerId } });
    if (!c) throw new BadRequestException('Customer not found.');
    return c;
  }

  // Backlinks 1000 / 750 / 500 / 250, by the plan chosen for the customer.
  private variantOf(c: Customer): B1000Variant { return variantOfPlan(backlinksPlanOf(c)) ?? V1000; }

  // What the customer registered: the keyword + page pairs (6 for 1000, 3 for 500), and whatever is still wrong with them.
  private registration(c: Customer, v: B1000Variant) {
    const prof = (c.profile || {}) as Record<string, unknown>;
    const keywords = list(prof.seed_keywords); const pages = list(prof.target_pages);
    const problems = [...validateLightProfile(prof, false, v.lines, true, true), ...pairProblems(keywords, pages, v.lines)];
    return { keywords, pages, problems: [...new Set(problems)] };
  }

  // Average DA / PA / SS of the sites loaded for a tier (SS only over the sites that have one).
  private tierMetrics(tier: number) {
    const ms = (B1000_SITES[tier as 1 | 2 | 3 | 4 | 5] || []).map((u) => this.metrics.of(u)).filter((m) => !!m && m.da !== null);
    const avg = (xs: (number | null | undefined)[]) => { const v = xs.filter((x): x is number => typeof x === 'number'); return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null; };
    return { avgDa: avg(ms.map((m) => m!.da)), avgPa: avg(ms.map((m) => m!.pa)), avgSs: avg(ms.map((m) => m!.ss)), measured: ms.length };
  }

  async overview(customerId: string, month?: string) {
    const c = await this.customer(customerId);
    const v = this.variantOf(c);
    const selected = !!variantOfPlan(backlinksPlanOf(c)) && (await this.layers.layerSelected(customerId, v.planLayer));
    const p = await this.gp.monthOf(customerId, month);
    const reg = this.registration(c, v);
    const sites = checkB1000Sites();
    const rows = await this.repo.find({ where: { projectId: p.id } });
    const done = (r: Bl1000Slot) => (r.status === 'published' ? 'published' : r.status === 'written' ? 'written' : 'planned');
    const perLayer = LAYER_REGISTRY.filter((d) => d.layer >= v.firstLayer && d.layer <= v.lastLayer).map((d) => {
      const t = v.tiers.find((x) => x.layer === d.layer) || null; const mine = rows.filter((r) => r.layerNo === d.layer);
      return { layer: d.layer, name: layerLabel(v, d.layer).name, day: d.day, dayLabel: d.dayLabel, expected: t ? blogsOfTier(t) : 0, tier: t?.tier ?? 0, label: t ? `${t.label} \u00b7 ${t.group}` : 'Plan Layer \u00b7 Topical Authority Cluster Template', words: t?.words ?? 0, blogs: mine.length, written: mine.filter((r) => done(r) !== 'planned').length, published: mine.filter((r) => r.status === 'published').length };
    });
    const stored = checkSlots(rows.map(asPlan), v);
    return {
      selected, plan: v.id, planLabel: v.label, lines: v.lines, planLayer: v.planLayer, firstLayer: v.firstLayer, lastLayer: v.lastLayer, month: p.monthIndex, days: daysOf(v), expectedBlogs: variantBlogs(v), siteTotal: B1000_SITE_TOTAL,
      tiers: v.tiers.map((t) => ({ tier: t.tier, label: t.label, publish: t.publish, ...this.tierMetrics(t.tier), sites: t.sites, blogsPerSite: t.perSite, blogs: blogsOfTier(t), words: t.words, layer: t.layer, layers: [t.layer], days: [t.startDay, t.endDay], group: t.group, role: t.roleLabel, links: t.targetKind === 'customer_page' ? "the customer's page of the line" : 'a blog of the same line one tier up' })),
      registration: { keywords: reg.keywords, pages: reg.pages, problems: reg.problems.slice(0, 12), ok: reg.problems.length === 0 },
      sites, generated: rows.length, planProblems: rows.length ? stored : [], perLayer,
      ready: selected && reg.problems.length === 0,
    };
  }

  // Creates (or refreshes) the blog rows of the month (the Topical Authority Cluster Template). Rows that already hold written / published work are left alone.
  async generate(customerId: string, month?: string) {
    const c = await this.customer(customerId);
    const v = this.variantOf(c);
    if (!variantOfPlan(backlinksPlanOf(c)) || !(await this.layers.layerSelected(customerId, v.planLayer))) throw new BadRequestException('A Backlinks plan (1000 / 750 / 500 / 250) is not the plan selected for this customer (Off Page SEO > Backlinks).');
    const reg = this.registration(c, v);
    if (reg.problems.length) throw new BadRequestException(`The registration details are not complete (${reg.problems.slice(0, 5).join('; ')}${reg.problems.length > 5 ? '; …' : ''}). The customer must give ${v.lines} different keywords and ${v.lines} different website pages first.`);
    const p = await this.gp.monthOf(customerId, month);
    const slots = planSlots(v);
    const bad = checkSlots(slots, v);
    if (bad.length) throw new BadRequestException(`The plan rules are inconsistent: ${bad.slice(0, 3).join('; ')}`);
    const have = new Map((await this.repo.find({ where: { projectId: p.id } })).map((r) => [r.blogNo, r]));
    let created = 0; let updated = 0; let kept = 0; const out: Bl1000Slot[] = [];
    for (const s of slots) {
      const seed = s.keywordRole === 'seed' ? reg.keywords[s.line - 1] : null;
      const plan = {
        layerNo: s.layerNo, day: s.day, kind: s.kind, tier: s.tier, line: s.line, siteNo: s.siteNo, site: siteOf(s.tier, s.siteNo), wordTarget: s.wordTarget,
        keywordRole: s.keywordRole, targetKind: s.targetKind, parentNo: s.parentNo, outbound: s.outbound,
      };
      const row = have.get(s.blogNo);
      if (row) {
        if (row.status !== 'planned') { kept++; continue; }
        Object.assign(row, plan);
        if (seed) { row.keyword = seed; row.anchorText = seed; }
        if (s.targetKind === 'customer_page') row.targetUrl = reg.pages[s.line - 1];
        out.push(row); updated++;
      } else {
        out.push(this.repo.create({
          customerId, projectId: p.id, monthIndex: p.monthIndex, blogNo: s.blogNo, ...plan,
          keyword: seed, anchorText: seed, targetUrl: s.targetKind === 'customer_page' ? reg.pages[s.line - 1] : null, status: 'planned', publishedUrl: null,
        }));
        created++;
      }
    }
    for (let i = 0; i < out.length; i += 200) await this.repo.save(out.slice(i, i + 200));
    return { month: p.monthIndex, created, updated, kept, total: slots.length };
  }

  async layerRows(customerId: string, layer: number, month?: string) {
    const v = this.variantOf(await this.customer(customerId));
    if (!Number.isInteger(layer) || layer < v.firstLayer || layer > v.lastLayer) throw new BadRequestException(`Layer must be ${v.firstLayer}-${v.lastLayer} for ${v.label}.`);
    const p = await this.gp.monthOf(customerId, month);
    const rows = await this.repo.find({ where: { projectId: p.id, layerNo: layer }, order: { blogNo: 'ASC' } });
    // Google and Bing status of each published link (daily check by the Engine; display only).
    const idx = await this.indexing.forUrls(rows.map((r) => r.publishedUrl)).catch(() => new Map<string, IndexBrief>());
    return { month: p.monthIndex, layer, rows: rows.map((r) => ({ ...r, ...this.metrics.brief(r.site), index: r.publishedUrl ? this.indexing.briefFor(idx, r.publishedUrl) : null })) };
  }
}
