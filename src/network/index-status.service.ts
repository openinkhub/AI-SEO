import { BadRequestException, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { IndexStatus, IndexStatusRun, SitemapState } from './index-status.entity';
import {
  GoogleProperty, IndexBrief, NOT_CHECKED, briefOf, buildDomains, dueRank, normalizeUrl, originOf, parseBing, parseGoogle, pickBingSite, pickGoogleProperty, sitemapKind, urlKey,
} from './index-status';
import { NETWORK_SITES } from './sites';

// Google and Bing indexing status (spec 2026-12-28). One daily job in the Engine; the 150 plugins send no indexing data.
//   Secrets live only in the Engine's environment variables (never in the plugins, the repository, the logs or the dashboard):
//     GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, GOOGLE_SEARCH_CONSOLE_REFRESH_TOKEN (scope webmasters.readonly, written by tools/index-status-google-signin.mjs)
//     BING_WEBMASTER_API_KEY
//   INDEX_STATUS=off switches the job off. INDEX_STATUS_MAX (default 6000) caps the checks of one run.
const env = (k: string) => (process.env[k] || '').trim();
const PER_PROPERTY_DAY = 1800; // of Google's 2,000 a day per property: 200 stay free for manual checks
const GAP_MS = 200; // at most 5 calls a second in total
const num = (v: unknown, d: number) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : d; };

class SigninNeeded extends Error {}
type Fetched = { status: number; body: any };

export interface SitemapRow { property: string; sitemap: string; http: number | null; lastDownloaded: string; errors: number; warnings: number; urls: number; pending: boolean; problem: string }
export interface SitemapJob { state: 'idle' | 'running' | 'done' | 'not_configured' | 'scope_needed' | 'signin_needed' | 'error'; mode: '' | 'submit' | 'status'; startedAt: string | null; finishedAt: string | null; message: string; total: number; ok: number; failed: number; rows: SitemapRow[] }

interface Ctx { gProps: GoogleProperty[]; bingSites: string[]; quotaStopped: Set<string>; perProp: Map<string, number>; bingOff: boolean }

@Injectable()
export class IndexStatusService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('IndexStatus');
  private timer: NodeJS.Timeout | null = null;
  private first: NodeJS.Timeout | null = null;
  private running = false;
  private lastCall = 0;
  private token: { v: string; exp: number } | null = null;
  private signin = false;

  constructor(
    @InjectRepository(IndexStatus) private readonly repo: Repository<IndexStatus>,
    @InjectRepository(IndexStatusRun) private readonly runs: Repository<IndexStatusRun>,
    @InjectRepository(SitemapState) private readonly smRepo: Repository<SitemapState>,
  ) {}

  onModuleInit() {
    void this.loadSitemapState();
    if (env('INDEX_STATUS').toLowerCase() === 'off') { this.log.warn('Google / Bing indexing status is switched off (INDEX_STATUS=off).'); return; }
    this.timer = setInterval(() => void this.tick(), 10 * 60 * 1000);
    this.first = setTimeout(() => void this.tick(), 5 * 60 * 1000);
    this.timer.unref(); this.first.unref();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); if (this.first) clearTimeout(this.first); }

  googleReady() { return !!(env('GOOGLE_OAUTH_CLIENT_ID') && env('GOOGLE_OAUTH_CLIENT_SECRET') && env('GOOGLE_SEARCH_CONSOLE_REFRESH_TOKEN')); }
  bingReady() { return !!env('BING_WEBMASTER_API_KEY'); }
  switchedOff() { return env('INDEX_STATUS').toLowerCase() === 'off'; }

  // Once a day: when the last run finished more than 23 hours ago (or never ran).
  async tick() {
    if (this.running || !(this.googleReady() || this.bingReady())) return;
    try {
      const run = await this.runs.findOne({ where: { id: 'main' } });
      const staleRunning = run?.state === 'running' && run.startedAt && Date.now() - new Date(run.startedAt).getTime() > 12 * 3600 * 1000;
      const last = run?.finishedAt ? new Date(run.finishedAt).getTime() : 0;
      if ((run?.state === 'running' && !staleRunning) || (run?.state === 'google_signin_needed' && !this.googleSigninFixed(run))) return;
      if (Date.now() - last >= 23 * 3600 * 1000) void this.execute();
    } catch (e: any) { this.log.warn(`tick: ${e.message}`); }
  }
  // After "Google sign-in needed" the job waits for a new token: the Engine is restarted with it, so the in-memory flag is clear.
  private googleSigninFixed(_run: IndexStatusRun) { return !this.signin; }

  // ---------- HTTP (secrets never reach a log line: only the status code is logged) ----------
  private async pace() { const wait = this.lastCall + GAP_MS - Date.now(); if (wait > 0) await new Promise((r) => setTimeout(r, wait)); this.lastCall = Date.now(); }
  private async call(url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}, timeoutMs = 30000): Promise<Fetched> {
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const r = await fetch(url, { ...init, signal: ac.signal });
      const txt = await r.text(); let body: any = null; try { body = txt ? JSON.parse(txt) : null; } catch { body = null; }
      return { status: r.status, body };
    } catch { return { status: 0, body: null }; } finally { clearTimeout(t); }
  }

  private async googleToken(): Promise<string> {
    if (this.token && this.token.exp > Date.now() + 60000) return this.token.v;
    const form = new URLSearchParams({ client_id: env('GOOGLE_OAUTH_CLIENT_ID'), client_secret: env('GOOGLE_OAUTH_CLIENT_SECRET'), refresh_token: env('GOOGLE_SEARCH_CONSOLE_REFRESH_TOKEN'), grant_type: 'refresh_token' });
    const r = await this.call('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form.toString() });
    if (r.status === 200 && r.body?.access_token) { this.token = { v: String(r.body.access_token), exp: Date.now() + Math.max(60, Number(r.body.expires_in) || 3600) * 1000 }; this.signin = false; return this.token.v; }
    if (r.status === 400 || r.status === 401) { this.signin = true; throw new SigninNeeded(); } // invalid_grant: password changed or access removed
    throw new Error(`Google token HTTP ${r.status}`);
  }

  private async googleProperties(): Promise<GoogleProperty[]> {
    const r = await this.call('https://www.googleapis.com/webmasters/v3/sites', { headers: { Authorization: `Bearer ${await this.googleToken()}` } });
    if (r.status === 401) { this.token = null; this.signin = true; throw new SigninNeeded(); }
    if (r.status !== 200) throw new Error(`Search Console site list HTTP ${r.status}`);
    return (Array.isArray(r.body?.siteEntry) ? r.body.siteEntry : []).map((e: any) => ({ siteUrl: String(e?.siteUrl || ''), permissionLevel: String(e?.permissionLevel || '') })).filter((e: GoogleProperty) => e.siteUrl);
  }

  private async inspect(url: string, prop: string): Promise<{ kind: 'ok'; res: NonNullable<ReturnType<typeof parseGoogle>> } | { kind: 'quota' } | { kind: 'error'; msg: string }> {
    await this.pace();
    const r = await this.call('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect', {
      method: 'POST', headers: { Authorization: `Bearer ${await this.googleToken()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ inspectionUrl: url, siteUrl: prop, languageCode: 'en-US' }),
    });
    if (r.status === 401) { this.token = null; throw new SigninNeeded(); }
    const reason = JSON.stringify(r.body?.error?.errors || r.body?.error?.status || '');
    if (r.status === 429 || (r.status === 403 && /quota|rateLimit|RESOURCE_EXHAUSTED/i.test(reason))) return { kind: 'quota' };
    if (r.status === 403) return { kind: 'error', msg: 'No permission on the Search Console property' };
    if (r.status !== 200) return { kind: 'error', msg: `Google HTTP ${r.status}` };
    const res = parseGoogle(r.body);
    return res ? { kind: 'ok', res } : { kind: 'error', msg: 'Google sent no index result' };
  }

  private bingUrl(path: string, q: Record<string, string>) {
    const p = new URLSearchParams({ apikey: env('BING_WEBMASTER_API_KEY'), ...q });
    return `https://ssl.bing.com/webmaster/api.svc/json/${path}?${p.toString()}`;
  }
  private async bingSites(): Promise<string[]> {
    await this.pace();
    const r = await this.call(this.bingUrl('GetUserSites', {}));
    return r.status === 200 && Array.isArray(r.body?.d) ? r.body.d.map((x: any) => String(x?.Url || '')).filter(Boolean) : [];
  }
  private async bingInfo(url: string, site: string): Promise<{ kind: 'ok'; res: ReturnType<typeof parseBing> } | { kind: 'key' } | { kind: 'quota' } | { kind: 'error'; msg: string }> {
    await this.pace();
    const r = await this.call(this.bingUrl('GetUrlInfo', { siteUrl: site, url }));
    if (r.status === 401 || r.status === 403) return { kind: 'key' };
    if (r.status === 429) return { kind: 'quota' };
    if (r.status === 200) return { kind: 'ok', res: parseBing(r.body) };
    // Bing answers 400 with an error code when the site is not registered or not verified there.
    return { kind: 'error', msg: r.status === 400 ? `Site not available in Bing${r.body?.ErrorCode != null ? ` (code ${Number(r.body.ErrorCode)})` : ''}` : `Bing HTTP ${r.status}` };
  }

  // ---------- The links ----------
  private async collect(): Promise<Map<string, string>> {
    const out = new Map<string, string>(); // urlKey -> normalized url
    const add = (u: unknown) => { const n = normalizeUrl(String(u ?? '')); if (n) out.set(urlKey(n), n); };
    const q = async (sql: string): Promise<any[]> => { try { return await this.repo.manager.query(sql); } catch (e: any) { this.log.warn(`link source skipped: ${String(e.message).slice(0, 120)}`); return []; } };
    // The sites' own audit reports hold every published article and business-profile URL the engine collects each day.
    for (const r of await q("SELECT DISTINCT url AS u FROM network_reports WHERE url <> ''")) add(r.u);
    for (const r of await q("SELECT DISTINCT url AS u FROM network_results WHERE url IS NOT NULL AND url <> ''")) add(r.u);
    for (const r of await q("SELECT DISTINCT url AS u FROM network_articles WHERE url IS NOT NULL AND url <> ''")) add(r.u);
    // Links the layers created.
    for (const r of await q("SELECT DISTINCT url AS u FROM layer31_posts WHERE status = 'published' AND url IS NOT NULL AND url <> ''")) add(r.u);
    for (const r of await q("SELECT DISTINCT publishedUrl AS u FROM tier_blogs WHERE publishedUrl IS NOT NULL AND publishedUrl <> ''")) add(r.u);
    for (const r of await q("SELECT DISTINCT blogUrl AS u FROM website_blogs WHERE blogUrl IS NOT NULL AND blogUrl <> ''")) add(r.u);
    for (const r of await q("SELECT DISTINCT publishedUrl AS u FROM bl1000_slots WHERE publishedUrl IS NOT NULL AND publishedUrl <> ''")) add(r.u);
    for (const r of await q("SELECT DISTINCT publishedUrl AS u FROM cluster_articles WHERE publishedUrl IS NOT NULL AND publishedUrl <> ''")) add(r.u);
    return out;
  }

  private async setRun(patch: Partial<IndexStatusRun>) {
    let r = await this.runs.findOne({ where: { id: 'main' } });
    if (!r) r = this.runs.create({ id: 'main', state: 'idle', startedAt: null, finishedAt: null, due: 0, checked: 0, quotaStopped: 0, message: '' });
    Object.assign(r, patch); await this.runs.save(r);
  }

  // ---------- One link ----------
  private async checkRow(row: IndexStatus, ctx: Ctx): Promise<'checked' | 'skipped' | 'quota'> {
    const gReady = this.googleReady(); const bReady = this.bingReady() && !ctx.bingOff;
    const now = new Date(); let answered = false; let gFailed = false;
    if (gReady) {
      const prop = pickGoogleProperty(row.url, ctx.gProps);
      if (!prop) {
        // The site is not in the Search Console account: nothing to ask Google or Bing (Bing imports its sites from Search Console).
        Object.assign(row, { googleProperty: '', googleIndexed: null, googleVerdict: '', googleCoverage: '', googleError: 'no_property', bingCrawled: null, bingError: 'no_site', checkedAt: now });
        await this.repo.save(row); return 'checked';
      }
      if (ctx.quotaStopped.has(prop) || (ctx.perProp.get(prop) || 0) >= PER_PROPERTY_DAY) return 'skipped';
      const g = await this.inspect(row.url, prop);
      if (g.kind === 'quota') { ctx.quotaStopped.add(prop); return 'quota'; }
      row.googleProperty = prop.slice(0, 255);
      if (g.kind === 'error') { row.googleError = g.msg.slice(0, 300); gFailed = true; }
      else {
        const x = g.res; answered = true; ctx.perProp.set(prop, (ctx.perProp.get(prop) || 0) + 1);
        Object.assign(row, { googleIndexed: x.indexed, googleVerdict: x.verdict, googleCoverage: x.coverage, googleIndexingState: x.indexingState, googleRobots: x.robots, googleFetch: x.fetch, googleLastCrawl: x.lastCrawl, googleCanonicalOk: x.canonicalOk, googleLink: x.link, googleError: '' });
      }
    }
    if (bReady) {
      const b = await this.bingInfo(row.url, pickBingSite(row.url, ctx.bingSites));
      if (b.kind === 'key') { ctx.bingOff = true; row.bingError = 'Bing API key refused'; }
      else if (b.kind === 'quota') { ctx.bingOff = true; row.bingError = 'Bing limit reached for today'; }
      else if (b.kind === 'error') row.bingError = b.msg.slice(0, 300);
      else { answered = true; Object.assign(row, { bingCrawled: b.res.crawled, bingLastCrawl: b.res.lastCrawl, bingDiscovery: b.res.discovery, bingHttp: b.res.http, bingSize: b.res.size, bingError: '' }); }
    }
    if (answered && !gFailed) row.checkedAt = now; // a Google error leaves the old time, so the link is tried again the next day
    await this.repo.save(row);
    return 'checked';
  }

  private async context(): Promise<Ctx> {
    return {
      gProps: this.googleReady() ? await this.googleProperties() : [],
      bingSites: this.bingReady() ? await this.bingSites() : [],
      quotaStopped: new Set(), perProp: new Map(), bingOff: false,
    };
  }

  // ---------- The daily job ----------
  async start() {
    if (this.running) throw new BadRequestException('The indexing check is already running.');
    if (!this.googleReady() && !this.bingReady()) throw new BadRequestException('Neither Google nor Bing is set up yet (see the setup steps for the Google sign-in and the Bing API key).');
    void this.execute();
    return { started: true };
  }

  private async execute() {
    if (this.running) return; this.running = true;
    let checked = 0; let quota = 0; let due = 0;
    try {
      if (!this.googleReady() && !this.bingReady()) { await this.setRun({ state: 'not_configured', message: 'Google sign-in and Bing API key are not set.' }); return; }
      await this.setRun({ state: 'running', startedAt: new Date(), finishedAt: null, due: 0, checked: 0, quotaStopped: 0, message: '' });
      // 1) every link the engine knows -> one row each
      const links = await this.collect();
      const have = new Set((await this.repo.find({ select: ['urlKey'] })).map((r) => r.urlKey));
      const fresh = [...links.entries()].filter(([k]) => !have.has(k)).map(([k, u]) => ({ urlKey: k, url: u, site: originOf(u).slice(0, 255) }));
      for (let i = 0; i < fresh.length; i += 200) { try { await this.repo.insert(fresh.slice(i, i + 200) as any); } catch (e: any) { this.log.warn(`insert: ${String(e.message).slice(0, 120)}`); } }
      // 2) what is due: never checked, then not indexed and older than 7 days, then indexed and older than 30 days
      const now = Date.now();
      const queue = (await this.repo.find({ select: ['id', 'checkedAt', 'googleIndexed'] }))
        .map((r) => ({ id: r.id, rank: dueRank(r, now), at: r.checkedAt ? new Date(r.checkedAt).getTime() : 0 }))
        .filter((x) => x.rank !== null).sort((a, b) => (a.rank as number) - (b.rank as number) || a.at - b.at)
        .slice(0, num(env('INDEX_STATUS_MAX'), 6000));
      due = queue.length; await this.setRun({ due });
      if (!due) { await this.setRun({ state: 'done', finishedAt: new Date(), message: 'Nothing due.' }); return; }
      // 3) check them, at most 5 calls a second in total
      const ctx = await this.context();
      for (let i = 0; i < queue.length; i += 50) {
        const rows = await this.repo.find({ where: { id: In(queue.slice(i, i + 50).map((x) => x.id)) } });
        const byId = new Map(rows.map((r) => [r.id, r]));
        for (const x of queue.slice(i, i + 50)) {
          const row = byId.get(x.id); if (!row) continue;
          const r = await this.checkRow(row, ctx);
          if (r === 'checked') checked++; else if (r === 'quota') quota++;
        }
        await this.setRun({ checked, quotaStopped: ctx.quotaStopped.size });
      }
      await this.setRun({ state: 'done', finishedAt: new Date(), checked, quotaStopped: ctx.quotaStopped.size, message: ctx.bingOff ? 'Bing was skipped (key refused or limit reached).' : '' });
    } catch (e: any) {
      if (e instanceof SigninNeeded) { await this.setRun({ state: 'google_signin_needed', finishedAt: new Date(), checked, message: 'Google sign-in needed: sign in again as openink.in@gmail.com.' }).catch(() => undefined); }
      else { this.log.error(`indexing check failed: ${String(e.message).slice(0, 200)}`); await this.setRun({ state: 'error', finishedAt: new Date(), checked, message: String(e.message).slice(0, 300) }).catch(() => undefined); }
    } finally { this.running = false; }
  }

  // One link now (admin): uses a little of the 200 calls a day kept free for this.
  // ---------- Sitemaps in Search Console (added 2026-12-28) ----------
  // Google reads a sitemap only if it is submitted in Search Console or listed in robots.txt. Submitting is a write and needs the
  // full "webmasters" scope ("tools/index-status-google-signin.mjs --sitemaps"); reading the status needs only the read-only scope.
  // Only properties that belong to a network site are touched. Started from the admin page; the result is kept in memory.
  private sm: SitemapJob = { state: 'idle', mode: '', startedAt: null, finishedAt: null, message: '', total: 0, ok: 0, failed: 0, rows: [] };
  sitemapState(): SitemapJob { return this.sm; }
  // The last finished sitemap job is saved, so a restart no longer empties the sitemap status.
  private async loadSitemapState() {
    try {
      const row = await this.smRepo.findOne({ where: { id: 'last' } });
      if (!row || this.sm.state !== 'idle') return;
      const j = JSON.parse(row.data) as SitemapJob;
      if (j && j.state === 'done' && Array.isArray(j.rows)) this.sm = j;
    } catch (e) { this.log.warn(`sitemap state not restored: ${String((e as Error)?.message || e).slice(0, 120)}`); }
  }
  private async saveSitemapState(job: SitemapJob) {
    try { await this.smRepo.save(this.smRepo.create({ id: 'last', data: JSON.stringify(job), savedAt: new Date() })); }
    catch (e) { this.log.warn(`sitemap state not saved: ${String((e as Error)?.message || e).slice(0, 120)}`); }
  }

  private sitemapHosts(): string[] {
    const out = new Set<string>();
    for (const s of NETWORK_SITES) { try { out.add(new URL(s.site).hostname.toLowerCase()); } catch { /* not a URL: skipped */ } }
    return [...out];
  }
  private sitemapsFor(prop: string, hosts: string[]): string[] {
    if (!prop.startsWith('sc-domain:')) { let h = ''; try { h = new URL(prop).hostname.toLowerCase(); } catch { return []; } return hosts.includes(h) ? [`${prop.replace(/\/+$/, '')}/sitemap.xml`] : []; }
    const d = prop.slice(10).toLowerCase();
    return hosts.filter((h) => h === d || h.endsWith(`.${d}`)).map((h) => `https://${h}/sitemap.xml`);
  }

  sitemapStart(mode: 'submit' | 'status'): SitemapJob {
    if (this.sm.state === 'running') return this.sm;
    const fresh: SitemapJob = { state: 'running', mode, startedAt: new Date().toISOString(), finishedAt: null, message: '', total: 0, ok: 0, failed: 0, rows: [] };
    if (!this.googleReady()) { this.sm = { ...fresh, state: 'not_configured', finishedAt: fresh.startedAt, message: 'Google is not set up yet.' }; return this.sm; }
    this.sm = fresh;
    void this.sitemapRun(fresh, mode);
    return fresh;
  }

  private async sitemapRun(job: SitemapJob, mode: 'submit' | 'status') {
    const done = (state: SitemapJob['state'], message: string) => { job.state = state; job.message = message; job.finishedAt = new Date().toISOString(); if (state === 'done') void this.saveSitemapState(job); };
    try {
      const hosts = this.sitemapHosts();
      const props = (await this.googleProperties()).map((p) => p.siteUrl).filter((p) => this.sitemapsFor(p, hosts).length);
      job.total = props.length;
      for (const prop of props) {
        const enc = encodeURIComponent(prop);
        if (mode === 'submit') {
          for (const sm of this.sitemapsFor(prop, hosts)) {
            await this.pace();
            const r = await this.call(`https://www.googleapis.com/webmasters/v3/sites/${enc}/sitemaps/${encodeURIComponent(sm)}`, { method: 'PUT', headers: { Authorization: `Bearer ${await this.googleToken()}` } });
            if (r.status === 403) return done('scope_needed', 'Google refused: the saved sign-in can only read. Run the sign-in helper again with --sitemaps, then submit again.');
            if (r.status === 401) { this.token = null; this.signin = true; return done('signin_needed', 'Google sign-in needed.'); }
            if (r.status === 429) return done('error', `Google's daily limit was reached after ${job.rows.length} sitemap(s). Try again tomorrow.`);
            const ok = r.status === 200 || r.status === 204;
            job.rows.push({ property: prop, sitemap: sm, http: r.status, lastDownloaded: '', errors: 0, warnings: 0, urls: 0, pending: false, problem: ok ? '' : `Google answered ${r.status}` });
            if (ok) job.ok++; else job.failed++;
          }
        } else {
          await this.pace();
          const r = await this.call(`https://www.googleapis.com/webmasters/v3/sites/${enc}/sitemaps`, { headers: { Authorization: `Bearer ${await this.googleToken()}` } });
          if (r.status === 401) { this.token = null; this.signin = true; return done('signin_needed', 'Google sign-in needed.'); }
          if (r.status === 429) return done('error', `Google's daily limit was reached after ${job.rows.length} sitemap(s). Try again tomorrow.`);
          if (r.status !== 200) { job.rows.push({ property: prop, sitemap: '(not read)', http: r.status, lastDownloaded: '', errors: 0, warnings: 0, urls: 0, pending: false, problem: `Google answered ${r.status}` }); job.failed++; continue; }
          const list: any[] = Array.isArray(r.body?.sitemap) ? r.body.sitemap : [];
          if (!list.length) { job.rows.push({ property: prop, sitemap: '(none submitted)', http: r.status, lastDownloaded: '', errors: 0, warnings: 0, urls: 0, pending: false, problem: 'no sitemap submitted' }); job.failed++; continue; }
          for (const e of list) {
            const urls = (Array.isArray(e?.contents) ? e.contents : []).reduce((a: number, c: any) => a + (Number(c?.submitted) || 0), 0);
            const errors = Number(e?.errors) || 0; const warnings = Number(e?.warnings) || 0; const pending = !!e?.isPending; const lastDownloaded = String(e?.lastDownloaded || '');
            const problem = errors ? `${errors} error(s)` : warnings ? `${warnings} warning(s)` : !lastDownloaded ? 'not read by Google yet' : pending ? 'pending' : '';
            job.rows.push({ property: prop, sitemap: String(e?.path || ''), http: r.status, lastDownloaded, errors, warnings, urls, pending, problem });
            if (problem) job.failed++; else job.ok++;
          }
        }
      }
      done('done', mode === 'submit'
        ? `Submitted ${job.ok} sitemap(s) on ${job.total} Search Console site(s)${job.failed ? `, ${job.failed} failed` : ''}. Google reads them within a few days; press "Check sitemap status" later.`
        : (() => {
          const waiting = job.rows.filter((r) => sitemapKind(r) === 'waiting').length; const issues = job.rows.filter((r) => sitemapKind(r) === 'issue').length;
          return `Checked ${job.rows.length} sitemap(s) on ${job.total} Search Console site(s): ${job.ok} fine${waiting ? `, ${waiting} waiting for Google to read them` : ''}${issues ? `, ${issues} with an issue` : ''}.`;
        })());
    } catch (e) {
      if (e instanceof SigninNeeded) return done('signin_needed', 'Google sign-in needed.');
      this.log.warn(`sitemap ${mode} stopped: ${String((e as Error)?.message || e).slice(0, 160)}`);
      done('error', 'The sitemap job stopped because of an error. Try again.');
    }
  }

  async checkNow(rawUrl: string): Promise<IndexBrief> {
    const url = normalizeUrl(rawUrl); if (!url) throw new BadRequestException('That is not a web address.');
    const row = await this.repo.findOne({ where: { urlKey: urlKey(url) } });
    if (!row) throw new BadRequestException('This link is not known to the Engine yet.');
    if (!this.googleReady() && !this.bingReady()) throw new BadRequestException('Neither Google nor Bing is set up yet.');
    try { await this.checkRow(row, await this.context()); }
    catch (e: any) { if (e instanceof SigninNeeded) throw new BadRequestException('Google sign-in needed: sign in again as openink.in@gmail.com.'); throw e; }
    return briefOf(row);
  }

  // ---------- Reading ----------
  // Status of many links at once (the reports call this). A link nobody has checked yet gets the "Not checked yet" brief.
  async forUrls(urls: (string | null | undefined)[]): Promise<Map<string, IndexBrief>> {
    const out = new Map<string, IndexBrief>(); const keys = new Map<string, string>();
    for (const u of urls) { const n = normalizeUrl(u); if (n) keys.set(urlKey(n), n); }
    const all = [...keys.keys()];
    for (let i = 0; i < all.length; i += 500) {
      const rows = await this.repo.find({ where: { urlKey: In(all.slice(i, i + 500)) } });
      for (const r of rows) out.set(keys.get(r.urlKey)!, briefOf(r));
    }
    for (const n of keys.values()) if (!out.has(n)) out.set(n, NOT_CHECKED);
    return out;
  }
  briefFor(map: Map<string, IndexBrief>, url: string | null | undefined): IndexBrief { return map.get(normalizeUrl(url)) || NOT_CHECKED; }

  async overview() {
    const run = await this.runs.findOne({ where: { id: 'main' } });
    const q = (sql: string): Promise<any[]> => this.repo.manager.query(sql);
    const n = (v: unknown) => Number(v) || 0;
    const [t] = await q("SELECT COUNT(*) urls, SUM(checkedAt IS NOT NULL) checked, SUM(googleIndexed = 1) indexed, SUM(googleIndexed = 0) notIndexed, SUM(googleIndexed = 0 AND googleCoverage LIKE 'URL is unknown%') unknown, SUM(googleError = 'no_property') noProperty, SUM(bingCrawled = 1) bingCrawled, SUM(bingCrawled = 0) bingNotCrawled, SUM(bingError = 'no_site' OR bingError LIKE 'Site not available%') bingNotSet FROM index_status");
    const reasons = await q("SELECT googleCoverage AS reason, COUNT(*) AS n FROM index_status WHERE googleIndexed = 0 GROUP BY googleCoverage ORDER BY n DESC LIMIT 15");
    const sites = await q("SELECT site, COUNT(*) urls, SUM(googleIndexed = 1) indexed, SUM(googleIndexed = 0) notIndexed, SUM(googleIndexed = 0 AND googleCoverage LIKE 'URL is unknown%') unknown, SUM(googleError = 'no_property') noProperty, SUM(bingCrawled = 1) bingCrawled, SUM(bingError = 'no_site' OR bingError LIKE 'Site not available%') bingNotSet, SUM(checkedAt IS NULL) unchecked FROM index_status GROUP BY site ORDER BY notIndexed DESC, urls DESC LIMIT 1000");
    const hostRows = sites.map((s) => ({ site: String(s.site), urls: n(s.urls), indexed: n(s.indexed), notIndexed: n(s.notIndexed), unknown: n(s.unknown), noProperty: n(s.noProperty), bingCrawled: n(s.bingCrawled), bingNotSet: n(s.bingNotSet), unchecked: n(s.unchecked) }));
    return {
      switchedOff: this.switchedOff(), running: this.running,
      google: { configured: this.googleReady(), signinNeeded: run?.state === 'google_signin_needed' || this.signin },
      bing: { configured: this.bingReady() },
      run: run ? { state: run.state, startedAt: run.startedAt, finishedAt: run.finishedAt, due: run.due, checked: run.checked, quotaStopped: run.quotaStopped, message: run.message } : null,
      totals: { urls: n(t?.urls), checked: n(t?.checked), googleIndexed: n(t?.indexed), googleNotIndexed: n(t?.notIndexed), notInSearchConsole: n(t?.noProperty), bingCrawled: n(t?.bingCrawled), bingNotCrawled: n(t?.bingNotCrawled), googleUnknown: n(t?.unknown), bingNotSet: n(t?.bingNotSet) },
      notIndexedReasons: reasons.map((r) => ({ reason: String(r.reason || 'No reason given'), count: n(r.n) })),
      sites: sites.map((s) => ({ site: String(s.site), urls: n(s.urls), googleIndexed: n(s.indexed), googleNotIndexed: n(s.notIndexed), bingCrawled: n(s.bingCrawled), unchecked: n(s.unchecked) })),
      domains: buildDomains(hostRows, this.sm.rows, this.sm.mode === 'submit' || this.sm.mode === 'status' ? this.sm.mode : ''),
    };
  }

  async rows(opts: { site?: string; q?: string; state?: string; limit?: number }) {
    const qb = this.repo.createQueryBuilder('r');
    if (opts.site) qb.andWhere('r.site = :s', { s: opts.site });
    if (opts.q) qb.andWhere('r.url LIKE :q', { q: `%${opts.q.replace(/[%_]/g, '')}%` });
    const st = opts.state;
    if (st === 'indexed') qb.andWhere('r.googleIndexed = 1');
    else if (st === 'not_indexed') qb.andWhere('r.googleIndexed = 0');
    else if (st === 'unchecked') qb.andWhere('r.checkedAt IS NULL');
    else if (st === 'bing_crawled') qb.andWhere('r.bingCrawled = 1');
    else if (st === 'bing_not_crawled') qb.andWhere('r.bingCrawled = 0');
    const rows = await qb.orderBy('r.checkedAt', 'DESC').take(Math.min(2000, Math.max(1, opts.limit || 500))).getMany();
    return rows.map((r) => ({ url: r.url, site: r.site, ...briefOf(r) }));
  }
}
