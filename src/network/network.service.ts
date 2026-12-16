import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CustomersService } from '../customers/customers.service';
import { decryptJson, encryptJson } from '../customer-apis/key-crypto';
import { NETWORK_SITES } from './sites';
import { Credential, loadCredential } from './network-signer';
import { callSite, fanout, NETWORK_PATHS, SiteResult } from './network-client';
import { buildAccount, buildAuthor, buildBusiness, buildKeys, buildRemove, Built, NetworkOptions } from './network-map';
import { NetworkResult } from './network-result.entity';

export type NetworkKind = 'account' | 'author' | 'profile' | 'profile-remove' | 'keys' | 'ping';
export type Scope = 'all' | 'live' | 'custom';
interface Job { kind: NetworkKind; total: number; done: number; startedAt: number; finishedAt?: number; error?: string }

const GLOBAL = '_global';
const PARALLEL: Record<NetworkKind, number> = { account: 15, author: 10, profile: 15, 'profile-remove': 15, keys: 15, ping: 25 };

@Injectable()
export class NetworkService {
  private readonly log = new Logger('Network');
  private readonly jobs = new Map<string, Job>();

  constructor(
    @InjectRepository(NetworkResult) private readonly repo: Repository<NetworkResult>,
    private readonly customers: CustomersService,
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
    };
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
      const want = (custom ?? []).map((u) => u.trim().replace(/\/+$/, '').toLowerCase()).filter(Boolean);
      const list = all.filter((s) => want.includes(s.site.toLowerCase())).map((s) => s.site);
      if (!list.length) throw new BadRequestException('None of the listed sites belong to the Openink network.');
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
    const dataOpts: NetworkOptions = { checkedOffline: true, commsConsent: true };
    const problems = {
      account: this.build('account', cust, dataOpts).problems,
      author: this.build('author', cust, dataOpts).problems,
      profile: this.build('profile', cust, dataOpts).problems,
      keys: this.build('keys', cust, dataOpts).problems,
    };
    const rows = await this.repo.find({ where: [{ customerId }, { customerId: GLOBAL }] });
    const shape = (r: NetworkResult) => ({
      site: r.site, status: r.status, http: r.http, message: r.message, url: r.url, mode: r.mode, verified: r.verified,
      detail: r.detail, hasKey: !!r.keyEnc, updatedAt: r.updatedAt,
    });
    const group = (cid: string, kind: string) => rows.filter((r) => r.customerId === cid && r.kind === kind).map(shape);
    const job = (key: string) => this.jobs.get(key) ?? null;
    return {
      config: this.config(),
      loginEmail: (cust.accountEmail || cust.contactEmail || '').trim(),
      problems,
      results: { account: group(customerId, 'account'), author: group(customerId, 'author'), profile: group(customerId, 'profile'), keys: group(customerId, 'keys') },
      ping: group(GLOBAL, 'ping'),
      job: job(customerId),
      pingJob: job(GLOBAL),
    };
  }

  // Starts a call on many sites in the background (135 sites do not fit in one web request) and returns at once.
  async start(customerId: string, kind: NetworkKind, opts: NetworkOptions, scope: Scope, custom?: string[]) {
    const cred = this.credential();
    const cust = kind === 'ping' ? null : await this.customers.findOne(customerId);
    const key = kind === 'ping' ? GLOBAL : customerId;
    const running = this.jobs.get(key);
    if (running && !running.finishedAt) throw new BadRequestException('A network call is already running. Wait for it to finish.');
    let sites = this.sitesFor(scope, custom);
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
    const job: Job = { kind, total: sites.length, done: 0, startedAt: Date.now() };
    this.jobs.set(key, job);
    void this.execute(key, customerId, kind, sites, built, cred, job);
    return { started: true, sites: sites.length };
  }

  private async execute(jobKey: string, customerId: string, kind: NetworkKind, sites: string[], built: Built, cred: Credential, job: Job) {
    const method = kind === 'ping' ? 'GET' : 'POST';
    const path = kind === 'ping' ? NETWORK_PATHS.ping : kind === 'account' ? NETWORK_PATHS.accounts : kind === 'author' ? NETWORK_PATHS.authors : kind === 'keys' ? NETWORK_PATHS.keys : NETWORK_PATHS.profiles;
    const body = kind === 'ping' ? '' : JSON.stringify(built.payload);
    const store = kind === 'ping' ? 'ping' : kind === 'profile-remove' ? 'profile' : kind;
    const cid = kind === 'ping' ? GLOBAL : customerId;
    try {
      await fanout(sites, method, path, body, cred, {
        parallel: PARALLEL[kind],
        onResult: async (r) => {
          job.done++;
          try { await this.save(cid, store, r); } catch (e: any) { this.log.warn(`save ${store} ${r.site}: ${e.message}`); }
        },
      });
    } catch (e: any) {
      job.error = e.message;
      this.log.error(`${kind} job failed: ${e.message}`);
    } finally {
      job.finishedAt = Date.now();
    }
  }

  private async save(customerId: string, kind: string, r: SiteResult) {
    let row = await this.repo.findOne({ where: { customerId, kind, site: r.site } });
    if (!row) row = this.repo.create({ customerId, kind, site: r.site, keyEnc: null, publishEndpoint: null });
    const b = r.body ?? {};
    row.status = r.status;
    row.http = r.http;
    let message = String(r.message || '');
    if (typeof b.api_key === 'string' && b.api_key) message = message.split(b.api_key).join('[key]');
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
    await this.repo.save(row);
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

  // exposed for tests
  async callOne(site: string, kind: 'ping', cred: Credential) { return callSite(site, 'GET', NETWORK_PATHS.ping, '', cred); }
}
