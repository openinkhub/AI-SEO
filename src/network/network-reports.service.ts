import { SiteMetricsService } from './site-metrics.service';
import { IndexStatusService } from './index-status.service';
import { INDEX_CSV_HEAD, IndexBrief, indexCsvCells } from './index-status';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit, BadRequestException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { NETWORK_SITES } from './sites';
import { Credential, loadCredential } from './network-signer';
import { callSite, siteBatches, SiteResult } from './network-client';
import { NetworkReport, NetworkReportNotice, NetworkReportSync } from './network-report.entity';

// SEO audit reports from the network sites (plugin 4.18.21+; the client package's openink-engine-reports.php, here in the Engine).
//   1. A site finishes its checks (1-5 minutes after publishing) and posts a short "report ready" notice to the Engine
//      (POST /api/v1/network-notice). The notice carries no content and is not trusted: it is only queued.
//   2. This service fetches each queued item with a signed POST /openink/v1/reports {mode:'get'}, and now and then asks every
//      site for anything checked since the last sweep {mode:'list'}, so items published directly on a site, or notices that
//      never arrived, are collected too.
//   3. The admin sees one row per item and site (Global API Settings) and can ask a site to re-check ({mode:'recheck'}).
export const REPORTS_PATH = '/openink/v1/reports';
const TYPES = ['article', 'business_profile'];
const hostOf = (u: string) => u.trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').replace(/[\/?#].*$/, '');
const num = (v: unknown, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const txt = (v: unknown, max: number) => (v == null ? '' : String(v)).slice(0, max);

export interface Status { running: boolean; phase: string; done: number; total: number; startedAt?: number; finishedAt?: number; stored: number; errors: string[] }

@Injectable()
export class NetworkReportsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('NetworkReports');
  private timer: NodeJS.Timeout | null = null;
  private first: NodeJS.Timeout | null = null;
  private lastSweep = 0;
  private status: Status = { running: false, phase: '', done: 0, total: 0, stored: 0, errors: [] };
  private noticeWindow: { at: number; n: number } = { at: 0, n: 0 };

  constructor(
    @InjectRepository(NetworkReport) private readonly repo: Repository<NetworkReport>,
    @InjectRepository(NetworkReportNotice) private readonly notices: Repository<NetworkReportNotice>,
    @InjectRepository(NetworkReportSync) private readonly syncRepo: Repository<NetworkReportSync>,
    private readonly metrics: SiteMetricsService,
    private readonly indexing: IndexStatusService,
  ) {}

  onModuleInit() {
    if ((process.env.NETWORK_REPORTS || '').toLowerCase() === 'off') { this.log.warn('Network report collection is switched off (NETWORK_REPORTS=off).'); return; }
    this.timer = setInterval(() => void this.tick(), 60 * 1000);
    this.first = setTimeout(() => void this.tick(), 150 * 1000);
    this.timer.unref(); this.first.unref();
  }

  onModuleDestroy() { if (this.timer) clearInterval(this.timer); if (this.first) clearTimeout(this.first); }

  private cred(): Credential | null { try { return loadCredential(); } catch { return null; } }

  // Every minute: fetch queued notices. A full sweep of all sites only once a day (NETWORK_REPORTS_SWEEP_MIN minutes, default 1440): the
  // "report ready" notices cover new articles, so the sweep is only the safety net, and it is not repeated after every restart.
  async tick() {
    if (this.status.running || !this.cred()) return;
    try {
      const sweepMs = Math.max(5, num(process.env.NETWORK_REPORTS_SWEEP_MIN, 1440)) * 60 * 1000;
      if (!this.lastSweep) { const ok = (await this.syncRepo.find()).map((x) => num(x.lastOk)); if (ok.length >= NETWORK_SITES.length / 2) this.lastSweep = Math.max(...ok) * 1000; }
      const queued = await this.notices.count();
      const due = Date.now() - this.lastSweep >= sweepMs;
      if (queued > 0 || due) await this.runSync(undefined, due);
    } catch (e: any) { this.log.warn(`tick: ${e.message}`); }
  }

  // ---- Notices (public endpoint; nothing in a notice is trusted) ----
  async addNotice(n: any): Promise<{ status: string }> {
    if (!n || typeof n !== 'object' || n.event !== 'report_ready') throw new BadRequestException('bad notice');
    const now = Date.now();
    if (now - this.noticeWindow.at > 60000) this.noticeWindow = { at: now, n: 0 };
    if (++this.noticeWindow.n > 600) return { status: 'ignored' }; // a flood cannot fill the table
    const host = hostOf(String(n.site || ''));
    const site = NETWORK_SITES.find((s) => hostOf(s.site) === host)?.site;
    const type = String(n.type || ''); const id = Math.floor(num(n.id));
    if (!site || !TYPES.includes(type) || id <= 0 || id > 2147483647) return { status: 'ignored' };
    if ((await this.notices.count({ where: { site } })) >= 500) return { status: 'ignored' };
    let row = await this.notices.findOne({ where: { site, type, itemId: id } });
    if (!row) row = this.notices.create({ site, type, itemId: id });
    row.checkedAt = String(Math.max(0, Math.floor(num(n.checked_at))));
    await this.notices.save(row);
    return { status: 'queued' };
  }

  // ---- Fetching ----
  // A signed POST with its own body per site, one hosting batch at a time (same rule as every other network call).
  private async fanBodies(bodies: Map<string, string>, cred: Credential, timeoutMs = 60000): Promise<Map<string, SiteResult>> {
    const out = new Map<string, SiteResult>();
    const batches = siteBatches([...bodies.keys()]);
    for (let b = 0; b < batches.length; b++) {
      await Promise.all(batches[b].map(async (s) => { out.set(s, await callSite(s, 'POST', REPORTS_PATH, bodies.get(s)!, cred, timeoutMs)); }));
      if (b < batches.length - 1) await new Promise((r) => setTimeout(r, 1000));
    }
    return out;
  }

  async store(site: string, r: any): Promise<void> {
    if (!r || typeof r !== 'object' || !TYPES.includes(String(r.type)) || !(num(r.id) > 0)) return;
    const links: any[] = Array.isArray(r.links) ? r.links : [];
    const biz = r.business_link && typeof r.business_link === 'object' ? r.business_link : null;
    const bizTxt = !biz ? '' : (!biz.found ? 'missing' : `${biz.ok === false ? 'broken' : 'ok'}${biz.dofollow ? ', dofollow' : ', nofollow'}`);
    const type = String(r.type); const itemId = Math.floor(num(r.id));
    let row = await this.repo.findOne({ where: { site, type, itemId } });
    if (!row) row = this.repo.create({ site, type, itemId });
    row.kind = txt(r.kind, 30); row.source = txt(r.source, 30); row.ref = txt(r.ref, 100); row.url = txt(r.url, 500); row.title = txt(r.title, 300);
    row.email = txt(r.author?.email ?? r.account?.email ?? '', 255);
    row.score = Math.round(num(r.score)); row.band = txt(r.band, 30);
    row.failed = Array.isArray(r.failed) ? r.failed.length : 0;
    row.brokenLinks = links.filter((l) => l && l.ok === false).length;
    row.businessLink = bizTxt; row.indexnow = txt(r.indexnow, 60);
    row.sitemap = r.sitemap == null ? null : (r.sitemap ? 1 : 0);
    row.checkedAt = String(Math.max(0, Math.floor(num(r.checked_at))));
    row.report = JSON.stringify(r).slice(0, 15 * 1024 * 1024);
    await this.repo.save(row);
  }

  getStatus(): Status { return this.status; }

  // Starts a background run (queued notices first, then optionally the sweep of every site). Returns at once.
  async start(only?: string[], sweep = true) {
    const cred = this.cred();
    if (!cred) throw new BadRequestException('The network signing key is not set (OPENINK_NETWORK_PRIVATE_KEY).');
    if (this.status.running) throw new BadRequestException('A report collection is already running.');
    void this.runSync(only, sweep);
    return { started: true };
  }

  private async runSync(only?: string[], sweep = true) {
    const cred = this.cred(); if (!cred || this.status.running) return;
    const all = NETWORK_SITES.map((s) => s.site);
    const want = only && only.length ? only.map(hostOf) : null;
    const sites = want ? all.filter((s) => want.includes(hostOf(s))) : all;
    const st: Status = { running: true, phase: 'notices', done: 0, total: 0, startedAt: Date.now(), stored: 0, errors: [] };
    this.status = st;
    try {
      // 1) queued notices: one signed "get" per notice, one notice per site per round
      const rows = (await this.notices.find({ order: { receivedAt: 'ASC' }, take: 2000 })).filter((n) => sites.includes(n.site));
      const by = new Map<string, NetworkReportNotice[]>();
      for (const n of rows) { if (!by.has(n.site)) by.set(n.site, []); by.get(n.site)!.push(n); }
      st.total = rows.length;
      while (by.size) {
        const bodies = new Map<string, string>(); const meta = new Map<string, NetworkReportNotice>();
        for (const [s, list] of [...by.entries()]) {
          const n = list.shift()!; meta.set(s, n);
          bodies.set(s, JSON.stringify({ mode: 'get', type: n.type, id: n.itemId }));
          if (!list.length) by.delete(s);
        }
        const res = await this.fanBodies(bodies, cred);
        for (const [s, r] of res) {
          const n = meta.get(s)!; st.done++;
          if (r.http === 200 && (r.body as any)?.status === 'ready') { try { await this.store(s, (r.body as any).report); st.stored++; } catch (e: any) { st.errors.push(`${s}: ${e.message}`); } }
          if (r.http === 200 || r.http === 404) await this.notices.delete({ id: n.id });
          else if (r.http !== 202 && !r.limited) st.errors.push(`${s} notice ${n.type} ${n.itemId}: ${r.message}`); // limited = already fetched today; the notice stays queued for tomorrow
        }
      }
      // 2) sweep: everything checked since the last successful sweep of each site (pages of 200)
      if (sweep) {
        st.phase = 'sweep'; st.done = 0; st.total = sites.length;
        const since = new Map<string, number>((await this.syncRepo.find()).map((x) => [x.site, num(x.since)]));
        let todo = sites; const finished = new Set<string>();
        for (let round = 0; todo.length && round < 20; round++) {
          const bodies = new Map(todo.map((s) => [s, JSON.stringify({ mode: 'list', since: since.get(s) ?? 0, limit: 200 })] as [string, string]));
          const res = await this.fanBodies(bodies, cred, 90000);
          const next: string[] = [];
          for (const [s, r] of res) {
            let sync = await this.syncRepo.findOne({ where: { site: s } });
            if (!sync) sync = this.syncRepo.create({ site: s, since: '0', lastOk: '0', lastError: '' });
            const list = (r.body as any)?.reports;
            if (r.http !== 200 || !Array.isArray(list)) {
              if (r.limited) { if (!finished.has(s)) { finished.add(s); st.done++; } continue; } // the sweep of this site was already made today
              sync.lastError = txt(`HTTP ${r.http} ${r.message}`, 400); await this.syncRepo.save(sync);
              st.errors.push(`${s} list: ${sync.lastError}`); if (!finished.has(s)) { finished.add(s); st.done++; } continue;
            }
            let max = since.get(s) ?? 0;
            for (const rep of list) { try { await this.store(s, rep); st.stored++; } catch (e: any) { st.errors.push(`${s}: ${e.message}`); } max = Math.max(max, num(rep?.checked_at)); }
            sync.since = String(max); sync.lastOk = String(Math.floor(Date.now() / 1000)); sync.lastError = '';
            await this.syncRepo.save(sync);
            if (list.length >= 200 && max > (since.get(s) ?? 0)) { since.set(s, max); next.push(s); } else if (!finished.has(s)) { finished.add(s); st.done++; }
          }
          todo = next;
        }
        this.lastSweep = Date.now();
      }
    } catch (e: any) { st.errors.push(e.message); this.log.error(`sync failed: ${e.message}`); }
    finally { st.running = false; st.finishedAt = Date.now(); st.errors = st.errors.slice(0, 50); }
  }

  // ---- Re-check ----
  // Ask sites to run the checks again; a new notice follows and the next run picks the new report up.
  async recheck(input: { site?: string; type?: string; id?: number | string; by?: string; value?: string }) {
    const cred = this.cred();
    if (!cred) throw new BadRequestException('The network signing key is not set (OPENINK_NETWORK_PRIVATE_KEY).');
    const bodies = new Map<string, string>();
    if (input.by === 'article-ref' || input.by === 'business-email') {
      const value = String(input.value || '').trim().slice(0, 255);
      if (!value) throw new BadRequestException('Nothing to re-check.');
      const rows = input.by === 'article-ref'
        ? await this.repo.find({ where: { type: 'article', ref: value } })
        : await this.repo.find({ where: { type: 'business_profile', email: value } });
      for (const r of rows) bodies.set(r.site, JSON.stringify({ mode: 'recheck', type: r.type, id: r.itemId }));
    } else {
      const site = NETWORK_SITES.find((s) => hostOf(s.site) === hostOf(String(input.site || '')))?.site;
      const type = String(input.type || ''); const id = Math.floor(num(input.id));
      if (!site || !TYPES.includes(type) || id <= 0) throw new BadRequestException('Unknown report.');
      bodies.set(site, JSON.stringify({ mode: 'recheck', type, id }));
    }
    if (!bodies.size) throw new BadRequestException('No report found to re-check.');
    const res = await this.fanBodies(bodies, cred);
    return { asked: res.size, ok: [...res.values()].filter((r) => r.ok).length, errors: [...res.values()].filter((r) => !r.ok).slice(0, 10).map((r) => `${r.site}: ${r.message}`) };
  }

  // ---- Reading ----
  async overview() {
    const all = await this.repo.createQueryBuilder('r').select(['r.kind AS kind', 'COUNT(*) AS n', 'AVG(r.score) AS avg', 'SUM(r.failed > 0) AS withFails', 'SUM(r.brokenLinks > 0) AS withBroken']).groupBy('r.kind').getRawMany();
    const sync = await this.syncRepo.find();
    return {
      status: this.status,
      queued: await this.notices.count(),
      lastSweep: this.lastSweep || null,
      switchedOff: (process.env.NETWORK_REPORTS || '').toLowerCase() === 'off',
      kinds: all.map((k: any) => ({ kind: k.kind || 'unknown', count: num(k.n), avgScore: Math.round(num(k.avg)), withFailedChecks: num(k.withFails), withBrokenLinks: num(k.withBroken) })),
      siteErrors: sync.filter((x) => x.lastError).map((x) => ({ site: x.site, error: x.lastError })).slice(0, 40),
      sitesCollected: sync.filter((x) => num(x.lastOk) > 0).length,
    };
  }

  async rows(opts: { kind?: string; q?: string; maxScore?: number; limit?: number }) {
    const qb = this.repo.createQueryBuilder('r').select(['r.site', 'r.type', 'r.itemId', 'r.kind', 'r.source', 'r.ref', 'r.url', 'r.title', 'r.email', 'r.score', 'r.band', 'r.failed', 'r.brokenLinks', 'r.businessLink', 'r.indexnow', 'r.sitemap', 'r.checkedAt']);
    if (opts.kind) qb.andWhere('r.kind = :k', { k: opts.kind });
    if (Number.isFinite(opts.maxScore)) qb.andWhere('r.score <= :m', { m: opts.maxScore });
    if (opts.q) qb.andWhere('(r.url LIKE :q OR r.title LIKE :q OR r.ref LIKE :q OR r.email LIKE :q)', { q: `%${opts.q.replace(/[%_]/g, '')}%` });
    const rows = await qb.orderBy('r.checkedAt', 'DESC').take(Math.min(2000, Math.max(1, opts.limit || 500))).getMany();
    const idx = await this.indexing.forUrls(rows.map((r) => r.url));
    return rows.map((r) => { const m = this.metrics.brief(r.site); return { ...r, da: m.da, pa: m.pa, ss: m.ss, checkedAt: num(r.checkedAt), index: this.indexing.briefFor(idx, r.url) }; });
  }

  async item(site: string, type: string, id: number) {
    const row = await this.repo.findOne({ where: { site: NETWORK_SITES.find((s) => hostOf(s.site) === hostOf(site))?.site || '-', type, itemId: id } });
    if (!row) throw new NotFoundException('No report for this item yet.');
    const index = this.indexing.briefFor(await this.indexing.forUrls([row.url]), row.url);
    try { const j = JSON.parse(row.report); return j && typeof j === 'object' && !Array.isArray(j) ? { ...j, index } : { index }; } catch { return { index }; }
  }

  // Full audit of guest-post articles (ref + site -> score, band, counts and the checks that need attention): admin Layer view and customer panel.
  async detailForRefs(refs: string[]): Promise<Map<string, { score: number; band: string; failed: number; brokenLinks: number; checkedAt: number; url: string; counts: Record<string, number>; checks: { label: string; status: string; detail: string }[]; index: IndexBrief }>> {
    const out = new Map<string, any>();
    if (!refs.length) return out;
    const rows = await this.repo.find({ where: { type: 'article', ref: In(refs) } });
    const idx = await this.indexing.forUrls(rows.map((r) => r.url));
    for (const r of rows) {
      let rep: any = {}; try { rep = JSON.parse(r.report); } catch { /* the score still shows */ }
      const checks = (Array.isArray(rep.failed) ? rep.failed : []).map((c: any) => ({ label: String(c?.label || c?.key || ''), status: String(c?.status || ''), detail: String(c?.detail || '').slice(0, 400) })).filter((c: any) => c.label);
      out.set(`${r.ref}|${r.site}`, { score: r.score, band: r.band, failed: r.failed, brokenLinks: r.brokenLinks, checkedAt: num(r.checkedAt), url: r.url, counts: rep.counts && typeof rep.counts === 'object' ? rep.counts : {}, checks, index: this.indexing.briefFor(idx, r.url) });
    }
    return out;
  }

  // Scores for guest-post rows: ref + site -> score, band, failed checks, broken links.
  async forRefs(refs: string[]): Promise<Map<string, { score: number; band: string; failed: number; brokenLinks: number; checkedAt: number; url: string; index: IndexBrief }>> {
    const out = new Map<string, any>();
    if (!refs.length) return out;
    const rows = await this.repo.find({ where: { type: 'article', ref: In(refs) }, select: ['site', 'ref', 'score', 'band', 'failed', 'brokenLinks', 'checkedAt', 'url'] });
    const idx = await this.indexing.forUrls(rows.map((r) => r.url));
    for (const r of rows) out.set(`${r.ref}|${r.site}`, { score: r.score, band: r.band, failed: r.failed, brokenLinks: r.brokenLinks, checkedAt: num(r.checkedAt), url: r.url, index: this.indexing.briefFor(idx, r.url) });
    return out;
  }

  csv(rows: Awaited<ReturnType<NetworkReportsService['rows']>>): string {
    const esc = (v: unknown) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const head = ['site', 'kind', 'source', 'ref', 'title', 'url', 'email', 'score', 'band', 'failed_checks', 'broken_links', 'business_link', 'indexnow', 'in_sitemap', 'checked_at', ...INDEX_CSV_HEAD];
    return [head.join(',')].concat(rows.map((r) => [r.site, r.kind, r.source, r.ref, r.title, r.url, r.email, r.score, r.band, r.failed, r.brokenLinks, r.businessLink, r.indexnow, r.sitemap, r.checkedAt ? new Date(r.checkedAt * 1000).toISOString() : '', ...indexCsvCells(r.index)].map(esc).join(','))).join('\n');
  }
}
