import { BadRequestException, Injectable, Logger, NotFoundException, Inject, OnApplicationBootstrap, forwardRef } from '@nestjs/common';
import { guestLayersOf, servicesOf } from '../portal/service-plans';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CustomersService } from '../customers/customers.service';
import { decryptJson, encryptJson } from '../customer-apis/key-crypto';
import { NETWORK_SITES } from './sites';
import { GUEST_SITE_LISTS } from '../layers/guest-sites';
import { Credential, loadCredential } from './network-signer';
import { getCallGate } from './call-limit';
import { BATCH_SIZE, callSite, fanout, hostingFamily, NETWORK_PATHS, pausedHostings, pausedUntilOf, SiteResult } from './network-client';
import { ArticleInput, registeredAtProblem, buildAccount, buildArticle, buildAuthor, buildBusiness, buildKeys, buildRemove, Built, loginEmail, NetworkOptions, REF_RE } from './network-map';
import { NetworkArticle, NetworkArticleDoc } from './network-article.entity';
import { NetworkSettings } from './network-settings.entity';
import { ENGINE_NOTICE_URL, SETTING_FIELDS } from './network-settings-fields';
import { NetworkResult } from './network-result.entity';
import { NetworkJob } from './network-job.entity';
import { authorFields, authorOverrides, authorValueProblems } from './author-details';
import { WebsitePublishService } from '../website-publish/website-publish.service';
import { isWebSite, WEB_SITE, websiteProfileOf } from './website-profile';

export type NetworkKind = 'account' | 'author' | 'profile' | 'profile-remove' | 'keys' | 'ping';
// 'missing' = only the sites that have no saved result yet for this step (continues a run that stopped part-way).
// 'failed' = only the sites with no result or whose last result is an error (retry what did not work).
export type Scope = 'all' | 'live' | 'custom' | 'missing' | 'failed';
interface Job { kind: NetworkKind | 'article' | 'settings'; total: number; done: number; startedAt: number; finishedAt?: number; error?: string }

const GLOBAL = '_global';

// Automatic retry of hosting-level failures (503, database down). Off with NETWORK_AUTO_RETRY=off.
const AUTO_RETRY_ON = (process.env.NETWORK_AUTO_RETRY || '').toLowerCase() !== 'off';
const AUTO_RETRY_MIN = Math.max(5, Number(process.env.NETWORK_AUTO_RETRY_MIN) || 30);   // wait before the next try; grows with each try
const AUTO_RETRY_MAX = Math.max(1, Math.min(10, Number(process.env.NETWORK_AUTO_RETRY_MAX) || 4));
const AUTO_KINDS = ['account', 'author', 'profile', 'keys', 'ping', 'settings'];

interface SaveCtx { auto: boolean; opts?: unknown; noRetry?: boolean }

@Injectable()
export class NetworkService implements OnApplicationBootstrap {
  private readonly log = new Logger('Network');
  private readonly jobs = new Map<string, Job>();

  constructor(
    @InjectRepository(NetworkResult) private readonly repo: Repository<NetworkResult>,
    @InjectRepository(NetworkJob) private readonly jobRepo: Repository<NetworkJob>,
    @InjectRepository(NetworkArticle) private readonly artRepo: Repository<NetworkArticle>,
    @InjectRepository(NetworkArticleDoc) private readonly docRepo: Repository<NetworkArticleDoc>,
    @InjectRepository(NetworkSettings) private readonly setRepo: Repository<NetworkSettings>,
    @Inject(forwardRef(() => CustomersService)) private readonly customers: CustomersService,
    private readonly website: WebsitePublishService,
  ) {}

  // Where the signing key stands (never the key itself).
  config() {
    let signing: 'ed25519' | 'hmac-secret' | 'none' = 'none';
    let problem = '';
    try {
      const c = loadCredential();
      signing = c ? (c.kind === 'ed25519' ? 'ed25519' : 'hmac-secret') : 'none';
    } catch (e: any) { problem = e.message; }
    return {
      signing, problem,
      sites: NETWORK_SITES.length,
      liveSites: NETWORK_SITES.filter((s) => s.live).length,
      keyStorage: !!(process.env.API_KEYS_SECRET || process.env.JWT_SECRET),
      batchSize: BATCH_SIZE,
      autoRetry: { on: AUTO_RETRY_ON, everyMin: AUTO_RETRY_MIN, max: AUTO_RETRY_MAX },
      paused: pausedHostings().map((p) => ({ host: p.host, until: p.until })),
    };
  }

  // Guest Post 10/20/40/60 customers get their account, Verified Author and publishing key only on the predefined sites of their plan
  // (Layers 31-35), never on the other network sites. Everyone else: null = no restriction.
  guestSitesOf(cust: any): string[] | null {
    if (!cust) return null;
    const layers = guestLayersOf(cust);
    if (!layers.length) return null;
    // Business Profile or Backlinks 1000/750/500/250 on top of Guest Post: they use the whole network, so no restriction.
    if (servicesOf(cust).some((p) => p.backlinkPlan === 'business_profile' || !!p.backlinkPlan?.startsWith('backlinks_'))) return null;
    const urls = [...new Set(layers.flatMap((l) => GUEST_SITE_LISTS[l] || []))];
    return urls.length ? urls.filter((u) => NETWORK_SITES.some((n) => n.site === u)) : null;
  }

  private credential(): Credential {
    let c: Credential | null;
    try { c = loadCredential(); } catch (e: any) { throw new BadRequestException(e.message); }
    if (!c) throw new BadRequestException('The network signing key is not set. Add OPENINK_NETWORK_PRIVATE_KEY (the private key from openink-keygen.php) to the server environment and restart.');
    return c;
  }

  // Only sites from the fixed list are ever contacted.
  sitesFor(scope: Scope, custom?: string[]): string[] {
    const all = NETWORK_SITES;
    if (scope === 'live') return all.filter((s) => s.live).map((s) => s.site);
    if (scope === 'custom') {
      // Match on the domain only: "crazyshots.co.in", "https://crazyshots.co.in/" and "www.crazyshots.co.in" are the same site.
      const host = (u: string) => u.trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').replace(/[\/?#].*$/, '');
      const want = (custom ?? []).map(host).filter(Boolean);
      const list = all.filter((s) => want.includes(host(s.site))).map((s) => s.site);
      if (!list.length) throw new BadRequestException(`None of the listed sites belong to the Openink network (${want.slice(0, 3).join(', ')}). Use the domain, e.g. crazyshots.co.in - app.crazyshots.co.in is a different site.`);
      return list;
    }
    return all.map((s) => s.site);
  }

  private build(kind: NetworkKind, cust: any, opts: NetworkOptions): Built {
    switch (kind) {
      case 'account': return buildAccount(cust, opts);
      case 'author': return buildAuthor(cust, opts);
      case 'profile': return buildBusiness(cust, opts);
      case 'profile-remove': return buildRemove(cust);
      case 'keys': return buildKeys(cust, opts);
      default: throw new BadRequestException('Unknown call.');
    }
  }

  // Everything the page needs: what is wrong per call (data only), the latest answer per site, the running job.
  async state(customerId: string) {
    const cust = await this.customers.findOne(customerId);
    const dataOpts: NetworkOptions = { checkedOffline: true, commsConsent: true, registeredAt: (cust as any).networkRegisteredAt || undefined };
    const problems = {
      account: this.build('account', cust, dataOpts).problems,
      author: this.build('author', cust, dataOpts).problems,
      profile: this.build('profile', cust, dataOpts).problems,
      keys: this.build('keys', cust, dataOpts).problems,
    };
    const guest = this.guestSitesOf(cust);
    const rows = (await this.repo.find({ where: [{ customerId }, { customerId: GLOBAL }] })).filter((r) => !guest || r.customerId === GLOBAL || guest.includes(r.site));
    const shape = (r: NetworkResult) => ({
      site: r.site, status: r.status, http: r.http, message: r.message, url: r.url, mode: r.mode, verified: r.verified,
      detail: r.detail, hasKey: !!r.keyEnc, updatedAt: r.updatedAt, retries: r.retries || 0, nextRetryAt: r.nextRetryAt || null,
    });
    const group = (cid: string, kind: string) => rows.filter((r) => r.customerId === cid && r.kind === kind).map(shape);
    const job = (key: string) => this.jobs.get(key) ?? null;
    const baseCfg = this.config();
    const cfg = guest ? { ...baseCfg, sites: guest.length, liveSites: NETWORK_SITES.filter((n) => n.live && guest.includes(n.site)).length, guestLayer: Number(guestLayersOf(cust)[0] ?? cust.guestPostLayer), guestSites: guest.length } : baseCfg;
    return {
      config: cfg,
      loginEmail: (cust.accountEmail || cust.contactEmail || '').trim(),
      registeredAt: (cust as any).networkRegisteredAt || '',
      options: this.savedOptions(cust),
      author: authorFields(cust.profile ?? {}),
      problems,
      results: { account: group(customerId, 'account'), author: group(customerId, 'author'), profile: group(customerId, 'profile'), keys: group(customerId, 'keys') },
      ping: group(GLOBAL, 'ping'),
      job: job(customerId),
      pingJob: job(GLOBAL),
    };
  }

  // Verified Author details (admin only). A value equal to what the onboarding form gives is not stored (it keeps following the
  // form); an emptied value goes back to the form's value. The result is the fresh list for the panel.
  // The account settings saved with the author details (type, consent ticks, Verified Business, notification, registration date).
  private savedOptions(cust: any) {
    let o: any = {};
    try { o = cust.networkOptions ? JSON.parse(cust.networkOptions) : {}; } catch { o = {}; }
    return {
      accountType: o.accountType === 'organization' ? 'organization' : 'publisher',
      checkedOffline: o.checkedOffline === true, commsConsent: o.commsConsent === true,
      businessReviewApproved: o.businessReviewApproved === true, sendNotification: o.sendNotification === true,
      registeredAt: cust.networkRegisteredAt || '',
    };
  }

  async saveAuthor(customerId: string, values: Record<string, unknown>, options?: Record<string, unknown>) {
    const cust = await this.customers.findOne(customerId);
    const problems = authorValueProblems(values);
    let reg = '';
    if (options && typeof options === 'object') {
      reg = String(options.registeredAt ?? '').trim().slice(0, 10);
      if (reg) { const bad = registeredAtProblem(reg); if (bad) problems.push(bad); }
    }
    if (problems.length) throw new BadRequestException({ message: problems });
    const profile = authorOverrides(cust.profile ?? {}, values);
    if (Object.keys(profile).length) await this.customers.update(customerId, { profile } as any);
    if (options && typeof options === 'object') {
      await this.customers.setNetworkOptions(customerId, JSON.stringify({
        accountType: options.accountType === 'organization' ? 'organization' : 'publisher',
        checkedOffline: options.checkedOffline === true, commsConsent: options.commsConsent === true,
        businessReviewApproved: options.businessReviewApproved === true, sendNotification: options.sendNotification === true,
      }));
      await this.customers.setNetworkRegisteredAt(customerId, reg || null);
    }
    const fresh = await this.customers.findOne(customerId);
    return { author: authorFields(fresh.profile ?? {}), options: this.savedOptions(fresh) };
  }

  // The account settings alone (ticks, account type, registration date): saved the moment they are changed, kept until edited again.
  async saveOptions(customerId: string, options: Record<string, unknown>) {
    const cust = await this.customers.findOne(customerId);
    const reg = String(options.registeredAt ?? '').trim().slice(0, 10);
    if (reg) { const bad = registeredAtProblem(reg); if (bad) throw new BadRequestException({ message: [bad] }); }
    await this.customers.setNetworkOptions(customerId, JSON.stringify({
      accountType: options.accountType === 'organization' ? 'organization' : 'publisher',
      checkedOffline: options.checkedOffline === true, commsConsent: options.commsConsent === true,
      businessReviewApproved: options.businessReviewApproved === true, sendNotification: options.sendNotification === true,
    }));
    await this.customers.setNetworkRegisteredAt(customerId, reg || null);
    const fresh = await this.customers.findOne(cust.id);
    return { options: this.savedOptions(fresh) };
  }

  // Starts a call on many sites in the background (135 sites do not fit in one web request) and returns at once.
  async start(customerId: string, kind: NetworkKind, opts: NetworkOptions, scope: Scope, custom?: string[], since?: string, resume?: NetworkJob, auto = false) {
    const cred = this.credential();
    const cust = kind === 'ping' ? null : await this.customers.findOne(customerId);
    const key = kind === 'ping' ? GLOBAL : customerId;
    const running = this.jobs.get(key);
    if (running && !running.finishedAt) throw new BadRequestException('A network call is already running. Wait for it to finish.');
    // Business Profile (Layer 30): openinkhub.io is the 185th site. It is reached by a direct call (a GitHub commit), not by the network API.
    const web = kind === 'profile' && (scope !== 'custom' || (custom ?? []).some(isWebSite));
    const netCustom = scope === 'custom' ? (custom ?? []).filter((u) => !isWebSite(u)) : custom;
    let sites = scope === 'custom' && web && !netCustom?.length ? [] : this.sitesFor(scope === 'missing' || scope === 'failed' ? 'all' : scope, netCustom);
    if (web) sites = [...sites, WEB_SITE];
    const guest = cust ? this.guestSitesOf(cust) : null;
    if (guest) {
      sites = sites.filter((s) => guest.includes(s));
      if (!sites.length) throw new BadRequestException(`This customer is on a Guest Post plan: calls go only to its ${guest.length} predefined sites. None of the listed sites is one of them.`);
    }
    if (scope === 'failed') {
      const store = kind === 'ping' ? 'ping' : kind === 'profile-remove' ? 'profile' : kind;
      const rows = await this.repo.find({ where: { customerId: kind === 'ping' ? GLOBAL : customerId, kind: store } });
      const good = new Set(rows.filter((r) => r.status !== 'error').map((r) => r.site));
      sites = sites.filter((s) => !good.has(s));
      // Sites the Engine is already going to retry by itself are left out, so a manual retry and the automatic one never overlap.
      const queued = new Map(rows.filter((r) => r.status === 'error' && r.nextRetryAt).map((r) => [r.site, r.nextRetryAt as Date]));
      const left = sites.filter((s) => !queued.has(s));
      if (!left.length && sites.length) throw new BadRequestException(this.autoRetryNote(sites.length, [...queued.values()]));
      sites = left;
      if (!sites.length) throw new BadRequestException('No site is left to retry: every site has a result without an error.');
    } else if (scope === 'missing') {
      const store = kind === 'ping' ? 'ping' : kind === 'profile-remove' ? 'profile' : kind;
      // 'since' (an automatic continuation of one run): a site counts as done only when it answered after that moment.
      const sinceMs = since ? Date.parse(since) : 0;
      const have = new Set((await this.repo.find({ where: { customerId: kind === 'ping' ? GLOBAL : customerId, kind: store } }))
        .filter((r) => !sinceMs || (r.updatedAt && new Date(r.updatedAt).getTime() >= sinceMs)).map((r) => r.site));
      sites = sites.filter((s) => !have.has(s));
      if (!sites.length) throw new BadRequestException('Every network site already has a result for this step.');
    }
    let built: Built = { payload: {}, problems: [] };
    if (cust) {
      built = this.build(kind, cust, opts);
      if (built.problems.length) throw new BadRequestException({ message: built.problems });
    }
    if (kind === 'keys') {
      // A key is shown once and each run adds one (a site allows 5): sites that already have one are skipped.
      const have = new Set((await this.repo.find({ where: { customerId, kind: 'keys' } })).filter((r) => r.keyEnc).map((r) => r.site));
      sites = sites.filter((s) => !have.has(s));
      if (!sites.length) throw new BadRequestException('Every selected site already has a publishing key for this customer.');
    }
    // The registration date used for this account call is remembered for the customer (empty = not sent, and cleared).
    if (kind === 'account') await this.customers.setNetworkRegisteredAt(customerId, String(opts.registeredAt ?? '').trim() || null);
    const job: Job = { kind, total: sites.length, done: 0, startedAt: Date.now() };
    this.jobs.set(key, job);
    // A run over all sites is remembered, so the Engine finishes it by itself if the hosting restarts it part-way (see resumeJobs).
    let row: NetworkJob | null = resume ?? null;
    if (!row && (scope === 'all' || scope === 'missing') && (kind === 'account' || kind === 'author' || kind === 'profile')) {
      try {
        await this.jobRepo.update({ customerId, status: 'running' }, { status: 'superseded' });
        row = await this.jobRepo.save(this.jobRepo.create({ customerId, kind, scope, options: JSON.stringify(opts), since: new Date().toISOString(), status: 'running', resumes: 0 }));
      } catch (e: any) { this.log.warn(`could not remember the run: ${e.message}`); }
    }
    void this.execute(key, customerId, kind, sites, built, cred, job, row?.id, opts, auto);
    return { started: true, sites: sites.length };
  }

  private async execute(jobKey: string, customerId: string, kind: NetworkKind, sites: string[], built: Built, cred: Credential, job: Job, rowId?: string, opts: NetworkOptions = {}, auto = false) {
    const method = kind === 'ping' ? 'GET' : 'POST';
    const path = kind === 'ping' ? NETWORK_PATHS.ping : kind === 'account' ? NETWORK_PATHS.accounts : kind === 'author' ? NETWORK_PATHS.authors : kind === 'keys' ? NETWORK_PATHS.keys : NETWORK_PATHS.profiles;
    const body = kind === 'ping' ? '' : JSON.stringify(built.payload);
    const store = kind === 'ping' ? 'ping' : kind === 'profile-remove' ? 'profile' : kind;
    const cid = kind === 'ping' ? GLOBAL : customerId;
    try {
      const net = sites.filter((s) => s !== WEB_SITE);
      if (net.length) await fanout(net, method, path, body, cred, {
        onResult: async (r) => {
          job.done++;
          try { await this.save(cid, store, r, { auto, opts, noRetry: kind === 'profile-remove' }); } catch (e: any) { this.log.warn(`save ${store} ${r.site}: ${e.message}`); }
        },
      });
      if (kind === 'profile' && sites.includes(WEB_SITE)) await this.profileToWebsite(customerId, built, job);
      if (rowId) await this.jobRepo.update(rowId, { status: 'done' }).catch(() => undefined);
    } catch (e: any) {
      if (rowId) await this.jobRepo.update(rowId, { status: 'failed' }).catch(() => undefined);
      job.error = e.message;
      this.log.error(`${kind} job failed: ${e.message}`);
    } finally {
      job.finishedAt = Date.now();
    }
  }

  // The 185th site of Layer 30: the page on openinkhub.io, built from the same data as the network call. The answer is saved like a site's answer.
  private async profileToWebsite(customerId: string, built: Built, job: Job) {
    let row = await this.repo.findOne({ where: { customerId, kind: 'profile', site: WEB_SITE } });
    if (!row) row = this.repo.create({ customerId, kind: 'profile', site: WEB_SITE, keyEnc: null, publishEndpoint: null });
    let status = 'error', message = '', http = 0;
    try {
      const out = await this.website.publishProfile({ ...websiteProfileOf(built.payload), existingUrl: row.url }, 'engine');
      status = row.url ? 'ok' : 'created'; http = 200; message = 'Published on openinkhub.io (direct call).'; row.url = out.url;
    } catch (e: any) {
      const m = e?.response?.message;
      message = (Array.isArray(m) ? m.join(' ') : String(m || e?.message || e)).slice(0, 600);
      this.log.warn(`business profile on openinkhub.io for ${customerId}: ${message}`);
    }
    row.status = status; row.http = http; row.message = message; row.mode = null; row.verified = null; row.detail = null;
    row.nextRetryAt = null; row.retries = 0; row.retryOpts = null; row.updatedAt = new Date();
    try { await this.repo.save(row); } catch (e: any) { this.log.warn(`save profile openinkhub.io: ${e.message}`); }
    job.done++;
  }

  private autoRetryNote(n: number, due: Date[]): string {
    const first = due.length ? new Date(Math.min(...due.map((d) => d.getTime()))) : null;
    return `${n} failed site(s) are already being retried automatically by the Engine${first ? ` (next try ${first.toISOString().slice(11, 16)} UTC)` : ''}. Nothing to do: no manual retry is needed, and it would overlap. Use "Only the sites I list" to force a site now.`;
  }

  // ---- Automatic retry of hosting-level failures ----
  private retryTimer: NodeJS.Timeout | null = null;
  private retryBusy = false;

  private startAutoRetry() {
    if (!AUTO_RETRY_ON) { this.log.warn('Automatic retry of failed sites is switched off (NETWORK_AUTO_RETRY=off).'); return; }
    this.retryTimer = setInterval(() => { void this.autoRetryTick().catch((e) => this.log.warn(`auto retry: ${e.message}`)); }, 60 * 1000);
    this.retryTimer.unref();
  }

  // Every minute: the sites whose retry time has come, one stream (customer + call, settings, health check) at a time. A stream is
  // skipped while one of its calls is running (that run uses the same lock as a manual one), and a site whose hosting account is
  // paused is left for the next minute.
  async autoRetryTick() {
    if (this.retryBusy || !AUTO_RETRY_ON) return;
    try { this.credential(); } catch { return; }
    this.retryBusy = true;
    try {
      const due = (await this.repo.find({ where: { status: 'error' } })).filter((r) => r.nextRetryAt && r.nextRetryAt.getTime() <= Date.now());
      const streams = new Map<string, NetworkResult[]>();
      for (const r of due) { if (pausedUntilOf(r.site)) continue; const k = `${r.customerId}|${r.kind}`; if (!streams.has(k)) streams.set(k, []); streams.get(k)!.push(r); }
      for (const [k, rows] of streams) {
        const [customerId, kind] = k.split('|');
        const key = customerId === GLOBAL && kind === 'ping' ? GLOBAL : customerId === GLOBAL ? '_settings' : customerId;
        const running = this.jobs.get(key);
        if (running && !running.finishedAt) continue;
        const sites = rows.map((r) => r.site);
        let opts: any = {}; try { opts = JSON.parse(rows[0].retryOpts || '{}'); } catch { /* defaults */ }
        try {
          if (customerId === GLOBAL && kind === 'settings') await this.settingsPush('custom', sites, opts.clearOverrides === true, false, true);
          else if (customerId === GLOBAL && kind === 'ping') await this.start('', 'ping', {}, 'custom', sites, undefined, undefined, true);
          else await this.start(customerId, kind as NetworkKind, opts as NetworkOptions, 'custom', sites, undefined, undefined, true);
          this.log.log(`automatic retry: ${kind} for ${customerId === GLOBAL ? 'the network' : customerId} on ${sites.length} site(s)`);
        } catch (e: any) {
          // Cannot be sent any more (customer deleted, details now incomplete, ...): stop retrying these sites; a person must look.
          await this.repo.update(rows.map((r) => r.id), { nextRetryAt: null });
          this.log.warn(`automatic retry of ${kind} for ${customerId} stopped: ${e.message}`);
        }
      }
    } finally { this.retryBusy = false; }
  }

  // After a start: finish the runs that were cut short. Only runs begun in the last 6 hours, at most 30 continuations each, and only the
  // sites that have not answered since the run began.
  onApplicationBootstrap() {
    const t = setTimeout(() => { this.resumeJobs().catch((e) => this.log.warn(`resume: ${e.message}`)); }, 15000);
    t.unref();
    this.startAutoRetry();
  }

  async resumeJobs() {
    const rows = await this.jobRepo.find({ where: { status: 'running' } });
    for (const row of rows) {
      const age = Date.now() - Date.parse(row.since);
      if (!(age < 6 * 3600 * 1000) || row.resumes >= 30) { await this.jobRepo.update(row.id, { status: 'expired' }); continue; }
      const live = this.jobs.get(row.customerId);
      if (live && !live.finishedAt) continue;
      row.resumes += 1;
      await this.jobRepo.update(row.id, { resumes: row.resumes });
      try {
        let opts: NetworkOptions = {};
        try { opts = JSON.parse(row.options); } catch { /* defaults */ }
        await this.start(row.customerId, row.kind as NetworkKind, opts, 'missing', undefined, row.scope === 'all' ? row.since : undefined, row);
        this.log.log(`continued the ${row.kind} run for ${row.customerId} (continuation ${row.resumes})`);
      } catch (e: any) {
        const done = /already has a result/.test(String(e && e.message));
        await this.jobRepo.update(row.id, { status: done ? 'done' : 'failed' });
        if (!done) this.log.warn(`could not continue the ${row.kind} run for ${row.customerId}: ${e.message}`);
      }
    }
  }

  private async save(customerId: string, kind: string, r: SiteResult, ctx: SaveCtx = { auto: false }) {
    let row = await this.repo.findOne({ where: { customerId, kind, site: r.site } });
    // Not sent because of the one-call-a-day limit: the last real answer of this site stays as it is (a created account stays "created", a
    // rejection keeps its reason). Only a failed row is set to be tried again just after midnight. A site with no answer yet shows the limit message.
    if (r.limited && row) {
      if (row.status === 'error' && r.retryAt && !ctx.noRetry && AUTO_RETRY_ON && AUTO_KINDS.includes(kind)) { row.nextRetryAt = new Date(r.retryAt); await this.repo.save(row); }
      return;
    }
    if (!row) row = this.repo.create({ customerId, kind, site: r.site, keyEnc: null, publishEndpoint: null });
    const b = r.body ?? {};
    row.status = r.status;
    row.http = r.http;
    row.updatedAt = new Date(); // an unchanged answer still counts as "answered now"
    let message = String(r.message || '');
    if (typeof b.api_key === 'string' && b.api_key) message = message.split(b.api_key).join('[key]');
    // A Business Profile call for an email with no login account on that site is answered with the account's personal-detail errors.
    if (kind === 'profile' && r.http === 422 && /full_name: required/i.test(message)) {
      message = 'No login account for this email on this site yet. Run step 1 (Create login account) and step 2 (Verified Author) first, then run this step again.';
    }
    row.message = message.slice(0, 600);
    row.url = this.pickUrl(b);
    row.mode = typeof b.mode === 'string' ? b.mode.slice(0, 12) : null;
    row.verified = typeof b.verified === 'boolean' ? b.verified : null;
    if (kind === 'keys' && r.ok && typeof b.api_key === 'string' && b.api_key) {
      row.keyEnc = encryptJson({ api_key: b.api_key });
      row.publishEndpoint = typeof b.publish_endpoint === 'string' ? b.publish_endpoint.slice(0, 500) : null;
    }
    const { api_key: _k, ...safe } = b as Record<string, unknown>;
    row.detail = Object.keys(safe).length ? JSON.stringify(safe).slice(0, 1500) : null;
    this.markRetry(row, kind, r, ctx);
    await this.repo.save(row);
  }

  // A hosting-level failure is tried again by the Engine itself (later, one hosting account at a time); anything else needs a person.
  private markRetry(row: NetworkResult, kind: string, r: SiteResult, ctx: SaveCtx) {
    row.retries = ctx.auto ? (row.retries || 0) + 1 : 0;
    row.nextRetryAt = null; row.retryOpts = null;
    // The daily limit held the call back: try again just after midnight (does not use up one of the automatic tries).
    if (r.limited && r.retryAt && !ctx.noRetry && AUTO_RETRY_ON && AUTO_KINDS.includes(kind)) {
      row.retries = ctx.auto ? Math.max(0, (row.retries || 1) - 1) : 0;
      row.nextRetryAt = new Date(r.retryAt); row.retryOpts = JSON.stringify(ctx.opts ?? {}).slice(0, 2000);
      return;
    }
    if (r.ok || !r.transient || ctx.noRetry || !AUTO_RETRY_ON || !AUTO_KINDS.includes(kind) || row.retries >= AUTO_RETRY_MAX) return;
    row.nextRetryAt = new Date(Date.now() + AUTO_RETRY_MIN * 60000 * (row.retries + 1));
    row.retryOpts = JSON.stringify(ctx.opts ?? {}).slice(0, 2000);
  }

  private pickUrl(b: Record<string, any>): string | null {
    const u = b.url || b.author_url || b.profile_url;
    return typeof u === 'string' && /^https?:\/\//i.test(u) ? u.slice(0, 500) : null;
  }

  // Decrypted publishing keys, for the admin's one-click download. Never listed on the page.
  async keys(customerId: string) {
    await this.customers.findOne(customerId);
    const rows = await this.repo.find({ where: { customerId, kind: 'keys' } });
    return rows.filter((r) => r.keyEnc).map((r) => ({
      site: r.site, publish_endpoint: r.publishEndpoint, api_key: decryptJson<{ api_key: string }>(r.keyEnc)?.api_key ?? null,
    }));
  }

  // One article to one site with its stored key. Used by the "send a test draft" button and, later, by the production layers.
  async publish(customerId: string, site: string, article: { title: string; content: string; status?: string }) {
    // Same one-call-a-day rule as every other network call (type key-publish, per customer and site).
    const gate = getCallGate();
    if (gate) { const d = await gate.check(site, 'key-publish', customerId).catch(() => ({ block: false } as { block: boolean; reason?: string })); if (d.block) return { ok: false, http: 0, message: d.reason || 'Daily limit.', url: null }; }
    const out = await this.publishWithKey(customerId, site, article);
    if (gate) await gate.record(site, 'key-publish', customerId, out.http > 0 && out.http < 500 && out.http !== 429 ? 'done' : 'failed', out.http).catch(() => undefined);
    return out;
  }

  private async publishWithKey(customerId: string, site: string, article: { title: string; content: string; status?: string }) {
    const row = await this.repo.findOne({ where: { customerId, kind: 'keys', site } });
    if (!row || !row.keyEnc || !row.publishEndpoint) throw new NotFoundException('This customer has no publishing key for that site yet.');
    const key = decryptJson<{ api_key: string }>(row.keyEnc)?.api_key;
    if (!key) throw new BadRequestException('The saved key cannot be decrypted (API_KEYS_SECRET changed?). Create the keys again.');
    const origin = new URL(site).origin;
    const ep = new URL(row.publishEndpoint);
    if (ep.origin !== origin) throw new BadRequestException('The saved publish endpoint does not belong to that site.');
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 45000);
    try {
      const res = await fetch(ep.toString(), {
        method: 'POST', redirect: 'manual', signal: ctl.signal,
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ title: article.title, content: article.content, status: article.status || 'draft' }),
      });
      const raw = await res.text();
      let json: any = null;
      try { json = raw ? JSON.parse(raw) : null; } catch { /* not JSON */ }
      return { ok: res.ok, http: res.status, message: (json && json.message) || raw.slice(0, 200) || `HTTP ${res.status}`, url: json && (json.url || json.link) || null };
    } catch (e: any) {
      return { ok: false, http: 0, message: e && e.name === 'AbortError' ? 'Timed out' : (e.message || 'No response'), url: null };
    } finally { clearTimeout(timer); }
  }


  // ---------------- Articles: signed publishing as a Verified Author, no API key (plugin 4.18.12+) ----------------

  private startArticleJob(customerId: string, sites: string[], body: string, action: string, ref: string) {
    const cred = this.credential();
    const running = this.jobs.get(customerId);
    if (running && !running.finishedAt) throw new BadRequestException('A network call is already running. Wait for it to finish.');
    if (!sites.length) throw new BadRequestException('No sites to send to.');
    const job: Job = { kind: 'article', total: sites.length, done: 0, startedAt: Date.now() };
    this.jobs.set(customerId, job);
    void (async () => {
      try {
        await fanout(sites, 'POST', NETWORK_PATHS.articles, body, cred, {
          timeoutMs: 90000,
          onResult: async (r) => {
            job.done++;
            try { await this.saveArticle(customerId, ref, action, r); } catch (e: any) { this.log.warn(`save article ${r.site}: ${e.message}`); }
          },
        });
      } catch (e: any) {
        job.error = e.message; this.log.error(`article job failed: ${e.message}`);
      } finally { job.finishedAt = Date.now(); }
    })();
    return { started: true, sites: sites.length, ref };
  }

  private async saveArticle(customerId: string, ref: string, action: string, r: SiteResult) {
    let row = await this.artRepo.findOne({ where: { customerId, ref, site: r.site } });
    if (!row) row = this.artRepo.create({ customerId, ref, site: r.site });
    const b = r.body ?? {};
    row.action = action;
    row.status = r.status.slice(0, 12);
    row.http = r.http;
    row.message = String(r.message || '').slice(0, 600);
    if (r.ok) {
      row.postId = b.post_id != null ? String(b.post_id).slice(0, 40) : row.postId;
      row.url = typeof b.url === 'string' && /^https?:\/\//i.test(b.url) ? b.url.slice(0, 500) : row.url;
      row.postStatus = typeof b.post_status === 'string' ? b.post_status.slice(0, 20) : (action === 'unpublish' ? 'draft' : action === 'delete' ? 'trash' : row.postStatus);
      row.quotaStatus = typeof b.quota_status === 'string' ? b.quota_status.slice(0, 40) : null;
    }
    await this.artRepo.save(row);
  }

  private loginOf(cust: any): string { return loginEmail(cust); }

  // New article or an edit (same ref): validates, keeps the text, sends to the chosen sites in the background.
  async publishArticle(customerId: string, input: ArticleInput, scope: Scope, custom?: string[]) {
    const cust = await this.customers.findOne(customerId);
    const email = this.loginOf(cust);
    const a: ArticleInput = { ...input };
    if (!a.ref || !String(a.ref).trim()) a.ref = `eng-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const { fields, problems } = buildArticle(a, email, (cust as any).networkRegisteredAt);
    if (problems.length) throw new BadRequestException({ message: problems });
    if (scope === 'all') throw new BadRequestException('Choose the sites the customer picked (live sites or a list), not every network site.');
    const sites = this.sitesFor(scope, custom);
    const ref = String(fields.ref);
    await this.credential();
    let doc = await this.docRepo.findOne({ where: { customerId, ref } });
    if (!doc) doc = this.docRepo.create({ customerId, ref });
    doc.title = String(fields.title).slice(0, 300);
    doc.payload = JSON.stringify(fields);
    doc.sites = sites.join('\n');
    const started = this.startArticleJob(customerId, sites, JSON.stringify({ ...fields, email, action: 'publish' }), 'publish', ref);
    await this.docRepo.save(doc);
    return started;
  }

  // One article to ONE network site and wait for the answer (Layer 31 guest posts). Same signed Verified-Author call as
  // publishArticle, but synchronous and with no customer-wide job lock, so ten posts can go out one after another.
  async publishArticleToSite(customerId: string, input: ArticleInput, site: string) {
    const cust = await this.customers.findOne(customerId);
    const email = this.loginOf(cust);
    const { fields, problems } = buildArticle({ ...input }, email, (cust as any).networkRegisteredAt);
    if (problems.length) throw new BadRequestException({ message: problems });
    const target = this.sitesFor('custom', [site]);
    if (target.length !== 1) throw new BadRequestException('Unknown network site.');
    const cred = this.credential();
    const ref = String(fields.ref);
    const checkOnly = input.check_only === true;
    const r = await callSite(target[0], 'POST', NETWORK_PATHS.articles, JSON.stringify({ ...fields, email, action: 'publish', ...(checkOnly ? { check_only: true } : {}) }), cred, 90000);
    const b = r.body ?? {};
    const screening = (b as any)?.data?.screening ?? (b as any)?.screening ?? null; // plugin 4.18.21+: rules, score and counts, also on a rejection
    const pluginVersion = typeof (b as any).plugin_version === 'string' ? (b as any).plugin_version : null;
    // Plugin 4.18.23+: an edit that moves the article answers with slug_change (old and new address); a refused edit says data.kept_published.
    const sc = (b as any).slug_change ?? (b as any)?.data?.slug_change;
    const addr = (re: RegExp): string | null => { if (!sc || typeof sc !== 'object') return null; for (const [k, v] of Object.entries(sc)) if (re.test(k) && typeof v === 'string' && /^https?:\/\//i.test(v)) return v.slice(0, 500); return null; };
    const slugChange = sc && typeof sc === 'object' ? { oldUrl: addr(/old|from|prev/i), newUrl: addr(/new|to|current/i) } : null;
    const keptPublished = (b as any)?.data?.kept_published === true;
    if (checkOnly) return { ok: r.ok, http: r.http, status: typeof (b as any).status === 'string' ? String((b as any).status) : r.status, message: r.message, body: r.body ?? null, screening, pluginVersion, url: null, postId: null, postStatus: null };
    try { await this.saveArticle(customerId, ref, 'publish', r); } catch (e: any) { this.log.warn(`save article ${r.site}: ${e.message}`); }
    let doc = await this.docRepo.findOne({ where: { customerId, ref } });
    if (!doc) doc = this.docRepo.create({ customerId, ref });
    doc.title = String(fields.title).slice(0, 300); doc.payload = JSON.stringify(fields); doc.sites = target[0];
    await this.docRepo.save(doc);
    return {
      ok: r.ok, http: r.http, status: r.status, message: r.message, body: r.ok ? null : (r.body ?? null), screening, pluginVersion,
      url: r.ok && typeof b.url === 'string' && /^https?:\/\//i.test(b.url) ? b.url.slice(0, 500) : null,
      postId: b.post_id != null ? String(b.post_id) : null,
      postStatus: typeof b.post_status === 'string' ? b.post_status : null,
      slugChange, keptPublished,
    };
  }

  // Plugin version a site reported at the last "Check all sites" (null when never checked).
  async siteVersion(site: string): Promise<string | null> {
    const row = await this.repo.findOne({ where: { customerId: '_global', kind: 'ping', site: site.replace(/\/+$/, '') } }) || await this.repo.findOne({ where: { customerId: '_global', kind: 'ping', site } });
    if (!row?.detail) return null;
    try { const d = JSON.parse(row.detail); return String(d.version || d.plugin_version || '') || null; } catch { return null; }
  }

  // One signed health check of ONE site, answered at once and stored like "Check all sites". Used when the stored version is missing or old
  // (a site that was updated after the last check must not be refused because of a stale number).
  async refreshSiteVersion(site: string): Promise<string | null> {
    try {
      const r = await callSite(site, 'GET', NETWORK_PATHS.ping, '', this.credential());
      await this.save(GLOBAL, 'ping', r, { auto: false, opts: {}, noRetry: true });
    } catch (e: any) { this.log.warn(`version check ${site}: ${e.message}`); }
    return this.siteVersion(site);
  }

  // Send the same ref again to the sites that failed (or never answered): the ref prevents duplicates.
  async retryArticle(customerId: string, ref: string) {
    const doc = await this.docRepo.findOne({ where: { customerId, ref } });
    if (!doc) throw new NotFoundException('Unknown article.');
    const cust = await this.customers.findOne(customerId);
    const rows = await this.artRepo.find({ where: { customerId, ref } });
    const done = new Set(rows.filter((r) => r.status !== 'error').map((r) => r.site));
    const sites = doc.sites.split('\n').filter((s) => s && !done.has(s));
    if (!sites.length) throw new BadRequestException('Every site already answered ok for this article.');
    const fields = JSON.parse(doc.payload);
    return this.startArticleJob(customerId, sites, JSON.stringify({ ...fields, email: this.loginOf(cust), action: 'publish' }), 'publish', ref);
  }

  // Unpublish (back to draft) or delete (to trash) on the sites where this ref was sent.
  async articleAction(customerId: string, ref: string, action: string) {
    if (action !== 'unpublish' && action !== 'delete') throw new BadRequestException('Action must be unpublish or delete.');
    if (!REF_RE.test(ref || '')) throw new BadRequestException('Unknown article.');
    const cust = await this.customers.findOne(customerId);
    const email = this.loginOf(cust);
    if (!email) throw new BadRequestException('Registered Email (the login email) is required.');
    const rows = await this.artRepo.find({ where: { customerId, ref } });
    const sites = rows.filter((r) => r.status !== 'error' && r.status !== (action === 'delete' ? 'deleted' : 'unpublished') && !(action === 'unpublish' && r.status === 'deleted')).map((r) => r.site);
    if (!sites.length) throw new BadRequestException(action === 'delete' ? 'Nothing left to delete.' : 'Nothing left to unpublish.');
    return this.startArticleJob(customerId, sites, JSON.stringify({ email, ref, action }), action, ref);
  }

  async articles(customerId: string) {
    await this.customers.findOne(customerId);
    const docs = await this.docRepo.find({ where: { customerId }, order: { updatedAt: 'DESC' }, take: 100 });
    const rows = await this.artRepo.find({ where: { customerId } });
    return docs.map((d) => {
      let fields: Record<string, unknown> = {};
      try { fields = JSON.parse(d.payload); } catch { /* keep empty */ }
      return {
        ref: d.ref, title: d.title, updatedAt: d.updatedAt, fields,
        sites: rows.filter((r) => r.ref === d.ref).map((r) => ({
          site: r.site, action: r.action, status: r.status, http: r.http, message: r.message, postId: r.postId,
          url: r.url, postStatus: r.postStatus, quotaStatus: r.quotaStatus, updatedAt: r.updatedAt,
        })),
      };
    });
  }

  // ---------------- Network settings: email / SMS / WhatsApp values pushed to every site (plugin 4.18.14+) ----------------

  private async settingValues(): Promise<Record<string, string>> {
    const row = await this.setRepo.findOne({ where: { id: 'main' } });
    return (row?.valuesEnc ? decryptJson<Record<string, string>>(row.valuesEnc) : null) ?? {};
  }

  // What the page shows: secrets only as "saved + last 4", plain values as saved. Never the secret itself.
  async settingsView() {
    const vals = await this.settingValues();
    const rows = await this.repo.find({ where: { customerId: GLOBAL, kind: 'settings' } });
    return {
      config: this.config(),
      fields: SETTING_FIELDS.map((f) => {
        const v = vals[f.name] ?? '';
        return {
          name: f.name, label: f.label, secret: f.secret, required: f.required, hint: f.hint ?? '', def: f.def ?? '',
          sent: f.site !== null, isSet: !!v, last4: f.secret && v ? v.slice(-4) : '', value: f.secret ? '' : v,
        };
      }),
      ready: SETTING_FIELDS.filter((f) => f.required).every((f) => !!vals[f.name]),
      results: rows.map((r) => ({ site: r.site, status: r.status, http: r.http, message: r.message, detail: r.detail, updatedAt: r.updatedAt, retries: r.retries || 0, nextRetryAt: r.nextRetryAt || null })),
      job: this.jobs.get('_settings') ?? null,
    };
  }

  // Save / change values. A blank secret keeps the saved one; a blank plain value removes it; `clear` removes named values.
  async settingsSave(input: Record<string, unknown>, clear: string[] = []) {
    this.credentialOnlyForStorage();
    const vals = await this.settingValues();
    const problems: string[] = [];
    for (const f of SETTING_FIELDS) {
      if (clear.includes(f.name)) { delete vals[f.name]; continue; }
      if (!(f.name in input)) continue;
      const v = String(input[f.name] ?? '').trim();
      if (!v) { if (!f.secret) delete vals[f.name]; continue; }
      const err = f.check ? f.check(v) : null;
      if (err) { problems.push(`${f.label}: ${err}`); continue; }
      vals[f.name] = v;
    }
    if (problems.length) throw new BadRequestException({ message: problems });
    for (const k of Object.keys(vals)) if (!SETTING_FIELDS.some((f) => f.name === k)) delete vals[k]; // drop removed fields
    let row = await this.setRepo.findOne({ where: { id: 'main' } });
    if (!row) row = this.setRepo.create({ id: 'main' });
    row.valuesEnc = encryptJson(vals);
    await this.setRepo.save(row);
    return this.settingsView();
  }

  private credentialOnlyForStorage() {
    if (!process.env.API_KEYS_SECRET && !process.env.JWT_SECRET) {
      throw new BadRequestException('Set API_KEYS_SECRET (any long random text) in the server environment before saving these values.');
    }
  }

  // Push the saved values to the chosen sites, or (statusOnly) just read what is ready on each site.
  async settingsPush(scope: Scope, custom: string[] | undefined, clearOverrides: boolean, statusOnly: boolean, auto = false) {
    const cred = this.credential();
    const running = this.jobs.get('_settings');
    if (running && !running.finishedAt) throw new BadRequestException('A settings call is already running. Wait for it to finish.');
    let sites = this.sitesFor(scope === 'failed' || scope === 'missing' ? 'all' : scope, custom);
    if (scope === 'failed' || scope === 'missing') {
      // Retry only what did not work last time: sites with no saved result, or (failed) whose last result is an error.
      const rows = await this.repo.find({ where: { customerId: GLOBAL, kind: 'settings' } });
      const good = new Set(rows.filter((r) => scope === 'missing' || r.status !== 'error').map((r) => r.site));
      sites = sites.filter((s) => !good.has(s));
      const queued = new Map(rows.filter((r) => r.status === 'error' && r.nextRetryAt).map((r) => [r.site, r.nextRetryAt as Date]));
      const left = sites.filter((s) => !queued.has(s));
      if (!left.length && sites.length && scope === 'failed') throw new BadRequestException(this.autoRetryNote(sites.length, [...queued.values()]));
      if (scope === 'failed') sites = left;
      if (!sites.length) throw new BadRequestException('No site is left to retry: every site has a result without an error.');
    }
    const body: Record<string, unknown> = { settings: {} };
    if (!statusOnly) {
      const vals = await this.settingValues();
      const missing = SETTING_FIELDS.filter((f) => f.required && !vals[f.name]).map((f) => f.label);
      if (missing.length) throw new BadRequestException({ message: missing.map((m) => `${m} is required before pushing`) });
      const settings: Record<string, string> = {};
      for (const f of SETTING_FIELDS) if (f.site && vals[f.name]) settings[f.site] = vals[f.name];
      if (!settings.engine_notify_url) settings.engine_notify_url = ENGINE_NOTICE_URL; // the sites send "report ready" notices to the Engine
      body.settings = settings;
      if (clearOverrides) body.clear_site_overrides = true;
    }
    const payload = JSON.stringify(body);
    const job: Job = { kind: 'settings', total: sites.length, done: 0, startedAt: Date.now() };
    this.jobs.set('_settings', job);
    void (async () => {
      try {
        await fanout(sites, 'POST', NETWORK_PATHS.settings, payload, cred, {
          onResult: async (r) => {
            job.done++;
            try { await this.saveSettingsResult(r, { auto, opts: { clearOverrides } }); } catch (e: any) { this.log.warn(`save settings ${r.site}: ${e.message}`); }
          },
        });
      } catch (e: any) { job.error = e.message; this.log.error(`settings job failed: ${e.message}`); } finally { job.finishedAt = Date.now(); }
    })();
    return { started: true, sites: sites.length, statusOnly };
  }

  // Only the readiness flags are kept (the sites never echo values, and nothing else is stored).
  private async saveSettingsResult(r: SiteResult, ctx: SaveCtx = { auto: false }) {
    let row = await this.repo.findOne({ where: { customerId: GLOBAL, kind: 'settings', site: r.site } });
    if (!row) row = this.repo.create({ customerId: GLOBAL, kind: 'settings', site: r.site, keyEnc: null, publishEndpoint: null });
    const b = r.body ?? {};
    row.status = r.status.slice(0, 12);
    row.http = r.http;
    row.message = String(r.message || '').slice(0, 600);
    row.url = null; row.mode = null; row.verified = null;
    const keep: Record<string, unknown> = {};
    if (b.ready && typeof b.ready === 'object') keep.ready = b.ready;
    if (Array.isArray(b.site_overrides)) keep.site_overrides = b.site_overrides.map((x: unknown) => String(x)).slice(0, 20);
    row.detail = Object.keys(keep).length ? JSON.stringify(keep).slice(0, 1500) : null;
    this.markRetry(row, 'settings', r, ctx);
    await this.repo.save(row);
  }

  // exposed for tests
  async callOne(site: string, kind: 'ping', cred: Credential) { return callSite(site, 'GET', NETWORK_PATHS.ping, '', cred); }
}
