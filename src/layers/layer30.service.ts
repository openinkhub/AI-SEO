import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Customer } from '../customers/customer.entity';
import { NetworkResult } from '../network/network-result.entity';
import { NETWORK_SITES } from '../network/sites';
import { WEB_NAME, WEB_SITE } from '../network/website-profile';
import { Project } from '../projects/project.entity';
import { todayInTz } from '../projects/month-cycle';
import { LayersService } from './layers.service';
import { GROUPS, Layer30CheckService } from './layer30-check.service';
import { IndexStatusService } from '../network/index-status.service';
import { INDEX_HEAD_HTML, NOT_CHECKED, indexCellsHtml } from '../network/index-status';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

// Layer 30 - Business Profile Link (Off Page SEO > Backlinks, Day 1): 185 sites = the 184 network sites + openinkhub.io (direct call).
// M0 is the first publish of the customer's Business Profile on the Openink network sites; later monthly cycles keep the same
// links and update them only when fresh content is needed. The links are not typed in: they are read from the network API's
// own answers (each site returns the public link of the profile it made, saved by NetworkService as kind 'profile').
@Injectable()
export class Layer30Service {
  constructor(
    @InjectRepository(NetworkResult) private readonly results: Repository<NetworkResult>,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    @InjectRepository(Customer) private readonly customers: Repository<Customer>,
    private readonly layers: LayersService,
    private readonly checks: Layer30CheckService,
    private readonly indexing: IndexStatusService,
  ) {}

  private async need30(customerId: string) {
    if (!(await this.layers.layerSelected(customerId, 30))) throw new BadRequestException('Layer 30 is not part of this customer’s plan.');
  }
  async startChecks(customerId: string) { await this.need30(customerId); return this.checks.start(customerId); }
  async startGoogle(customerId: string, limit?: number) { await this.need30(customerId); return this.checks.startGoogle(customerId, limit); }

  private async monthOf(customerId: string, month?: string): Promise<Project> {
    if (month) {
      const idx = parseInt(String(month).replace(/^m/i, ''), 10);
      if (isNaN(idx)) throw new BadRequestException('month is required, e.g. M0.');
      const p = await this.projects.findOne({ where: { customerId, monthIndex: idx } });
      if (!p) throw new NotFoundException(`No month ${month} for this customer.`);
      return p;
    }
    const today = todayInTz();
    const all = await this.projects.find({ where: { customerId }, order: { monthIndex: 'ASC' } });
    const p = all.find((x) => x.monthStartDate && x.monthEndDate && x.monthStartDate <= today && today <= x.monthEndDate) || all[0];
    if (!p) throw new NotFoundException('This customer has no months yet.');
    return p;
  }

  async view(customerId: string, month?: string) {
    const project = await this.monthOf(customerId, month);
    const rows = await this.results.find({ where: { customerId, kind: 'profile' } });
    const by = new Map(rows.map((r) => [r.site, r]));
    const reps = await this.checks.reports(customerId);
    // Google and Bing status of each Business Profile link (daily check by the Engine; display only).
    const idxMap = await this.indexing.forUrls(rows.map((r) => r.url)).catch(() => new Map());
    const items = [...NETWORK_SITES.map((s) => ({ site: s.site, name: s.name })), { site: WEB_SITE, name: WEB_NAME }].map((s, i) => {
      const r = by.get(s.site);
      const linked = !!(r && r.url && ['created', 'exists', 'ok'].includes(r.status));
      return {
        no: i + 1,
        site: s.site,
        name: s.name,
        url: linked ? r!.url : null,
        index: linked ? this.indexing.briefFor(idxMap, r!.url) : null,
        status: r ? r.status : 'not sent',
        message: r && r.status === 'error' ? r.message : '',
        updatedAt: r ? r.updatedAt : null,
        check: ((rep) => rep ? { checkedAt: rep.updatedAt, httpStatus: rep.httpStatus, passed: rep.passed, total: rep.total, message: rep.message, google: rep.googleIndexed, googleCheckedAt: rep.googleCheckedAt, items: rep.report ? JSON.parse(rep.report) : [] } : null)(reps.get(s.site)),
      };
    });
    const total = items.length;
    const linked = items.filter((x) => x.url).length;
    const firstPublishedAt = rows.length ? new Date(Math.min(...rows.map((r) => new Date(r.updatedAt).getTime()))).toISOString() : null;
    // "Updated this month": any site answer saved inside this month's dates (M0: that is the first publish itself).
    const from = project.monthStartDate ? new Date(project.monthStartDate + 'T00:00:00Z').getTime() : 0;
    const to = project.monthEndDate ? new Date(project.monthEndDate + 'T23:59:59Z').getTime() : Number.MAX_SAFE_INTEGER;
    const touched = rows.filter((r) => { const t = new Date(r.updatedAt).getTime(); return t >= from && t <= to; }).length;
    const m0 = project.monthIndex === 0;
    const note = m0
      ? 'M0 is the first publish of the Business Profile on the network sites.'
      : touched
        ? `Updated on ${touched} site(s) this month (only done when fresh content is needed).`
        : 'Same links as M0. They are updated only when fresh content is needed.';
    return {
      layer: 30,
      month: project.monthCode,
      monthIndex: project.monthIndex,
      mode: m0 ? 'first_publish' : touched ? 'updated' : 'unchanged',
      note,
      total,
      linked,
      complete: total > 0 && linked === total,
      firstPublishedAt,
      updatedThisMonth: touched,
      items,
      groups: GROUPS,
      summary: this.summary(items),
      checkJob: this.checks.job(customerId),
    };
  }

  // Per checklist item: how many of the checked links pass / fail / were not checked.
  private summary(items: Array<{ check: any }>) {
    const checked = items.filter((x) => x.check && x.check.items.length);
    const map = new Map<string, { group: string; id: string; label: string; pass: number; fail: number; na: number }>();
    for (const x of checked) for (const i of x.check.items) {
      const m = map.get(i.group + '/' + i.id) || { group: i.group, id: i.id, label: i.label, pass: 0, fail: 0, na: 0 };
      if (i.ok === true) m.pass++; else if (i.ok === false) m.fail++; else m.na++;
      map.set(i.group + '/' + i.id, m);
    }
    const google = { indexed: items.filter((x) => x.check && x.check.google === true).length, notIndexed: items.filter((x) => x.check && x.check.google === false).length, asked: items.filter((x) => x.check && x.check.google !== null && x.check.google !== undefined).length };
    return { checked: checked.length, items: Array.from(map.values()), google };
  }

  // Customer panel (x-api-key): complete=false (no html) until every site has returned its link.
  async customerView(wpUserId: string, month?: string) {
    const c = await this.customers.findOne({ where: { wpUserId } });
    if (!c) throw new NotFoundException(`No customer synced for WP user ${wpUserId}`);
    if (!(await this.layers.layerSelected(c.id, 30))) return { layer: 30, month: month || '', total: 0, expected: 0, note: '', complete: false, notSelected: true };
    const v = await this.view(c.id, month);
    const base = { layer: 30, month: v.month, total: v.linked, expected: v.total, note: v.note, complete: v.complete };
    if (!v.complete) return base;
    const groupText = (x: (typeof v.items)[number], key: string) => {
      const its = (x.check?.items || []).filter((i: any) => i.group === key && i.ok !== null);
      return its.length ? `${its.filter((i: any) => i.ok).length}/${its.length}` : '-';
    };
    const checked = v.summary.checked > 0;
    // Google / Bing columns: the daily Search Console + Bing check; until a link has been checked, the older Layer 30 Google check (if any) fills the Google cell.
    const idxCells = (x: (typeof v.items)[number]) => {
      const old = x.check && x.check.google !== null && x.check.google !== undefined ? (x.check.google ? 'Indexed' : 'Not found') : null;
      return (x.index && x.index.checkedAt) || old === null ? indexCellsHtml(x.index) : `<td>${old}</td><td>${esc(NOT_CHECKED.bingText)}</td>`;
    };
    const rows = v.items.map((x) => `<tr><td>${x.no}</td><td>${esc(x.name)}</td><td><a href="${esc(String(x.url))}" target="_blank" rel="noopener">${esc(String(x.url))}</a></td>` + idxCells(x) +
      (checked ? `<td>${x.check ? `${x.check.passed}/${x.check.total}` : '-'}</td>${GROUPS.map((g) => `<td>${x.check ? groupText(x, g.key) : '-'}</td>`).join('')}` : '') + '</tr>').join('');
    const head = `<th>#</th><th>Site</th><th>Business Profile link</th>${INDEX_HEAD_HTML}` + (checked ? `<th>Checks passed</th>${GROUPS.map((g) => `<th>${esc(g.label)}</th>`).join('')}` : '');
    let summary = '';
    if (checked) {
      const g = v.summary.google;
      const srows = v.summary.items.map((i) => `<tr><td>${esc(GROUPS.find((x) => x.key === i.group)?.label || i.group)}</td><td>${esc(i.label)}</td><td>${i.pass}</td><td>${i.fail}</td></tr>`).join('');
      summary = `<h3>Checklist report</h3><p>${v.summary.checked} of ${v.linked} links checked${g.asked ? `. Google index: ${g.indexed} indexed, ${g.notIndexed} not found yet` : ''}.</p>` +
        `<table class="widefat striped"><thead><tr><th>Group</th><th>Check</th><th>Links passing</th><th>Links failing</th></tr></thead><tbody>${srows}</tbody></table><h3>Links</h3>`;
    }
    return { ...base, html: `${summary}<table class="widefat striped"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>` };
  }
}
