import { Credential, signedHeaders } from './network-signer';
import { NETWORK_PATHS } from './network-paths';
import { classify, getCallGate, outcomeOf } from './call-limit';

export { NETWORK_PATHS };

export interface SiteResult {
  site: string;
  http: number;
  ok: boolean;
  status: string; // created | exists | ok | removed | kept | error
  message: string;
  body: Record<string, any> | null;
  // The hosting (not the plugin) refused or failed before the plugin ran: 502/503/504/429 web page, or WordPress "database connection" page.
  // Nothing was done on the site, so the same call can safely be sent again.
  transient?: boolean;
  // Not sent at all: this hosting account answered 503 / database errors a moment ago and is being left alone for a while.
  paused?: boolean;
  // Not sent at all: the one-call-a-day limit (call-limit.ts). retryAt = when the next call is allowed (ms since 1970).
  limited?: boolean;
  retryAt?: number;
}

const OK_STATUSES = ['created', 'exists', 'ok', 'removed', 'kept', 'updated', 'unpublished', 'deleted', 'unchanged'];

const plainText = (raw: string) => raw.replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

// A web page instead of the plugin's JSON answer: say what it means, in one line, instead of pasting the page.
export function hostingProblem(http: number, raw: string): { message: string; transient: boolean } | null {
  if (!raw || !/<\s*(!doctype|html|body|h1)\b/i.test(raw)) return null;
  const t = plainText(raw);
  if (/error establishing a database connection/i.test(t)) return { message: 'The site\'s database is not answering ("Error establishing a database connection"). Try again later.', transient: true };
  if (http === 503) return { message: 'The hosting answered 503 Service Unavailable (the site is overloaded or restarting). Try again later.', transient: true };
  if (http === 502 || http === 504) return { message: `The hosting answered ${http} ${http === 502 ? 'Bad Gateway' : 'Gateway Timeout'} (the site is overloaded or restarting). Try again later.`, transient: true };
  if (http === 429) return { message: 'The hosting answered 429 Too Many Requests (it is limiting calls). Try again later.', transient: true };
  return { message: `The site answered with a web page instead of data (HTTP ${http}): ${t.slice(0, 120)}`, transient: false };
}

function pickMessage(json: any, http: number, raw: string): string {
  if (json && typeof json === 'object') {
    if (typeof json.message === 'string' && json.message) return json.message;
    if (Array.isArray(json.notes) && json.notes.length) return json.notes.join(' ');
    if (json.data && Array.isArray(json.data.errors)) return json.data.errors.join('; ');
    if (Array.isArray(json.errors)) return json.errors.map((e: unknown) => String(e)).join('; ');
  }
  // A JSON answer without a message is never echoed (it can carry a publishing key); only a non-JSON body is.
  if (json && typeof json === 'object') return typeof json.status === 'string' && json.status ? json.status : `HTTP ${http}`;
  const hp = hostingProblem(http, raw);
  if (hp) return hp.message;
  return raw ? plainText(raw).slice(0, 200) : `HTTP ${http}`;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// One signed request to one site. A fresh signature per site (its own timestamp).
// A hosting-level failure (see SiteResult.transient) is sent again up to `retries` times, waiting a little longer each time.
export async function callSite(site: string, method: 'GET' | 'POST', path: string, body: string, cred: Credential, timeoutMs = 45000, fetchImpl: typeof fetch = fetch, retries = 2): Promise<SiteResult> {
  // One call a day per site, call type and subject (see call-limit.ts). A failure of the limit store never stops a call.
  const gate = getCallGate();
  const kind = gate ? classify(method, path, body) : null;
  if (gate && kind) {
    try {
      const d = await gate.check(site, kind.type, kind.subject);
      if (d.block) return { site, http: 0, ok: false, status: 'error', message: d.reason || 'Daily limit.', body: null, limited: true, retryAt: d.retryAt };
    } catch { /* fail open */ }
  }
  let r = await callSiteOnce(site, method, path, body, cred, timeoutMs, fetchImpl);
  for (let i = 0; i < retries && r.transient; i++) {
    await sleep(3000 * (i + 1));
    r = await callSiteOnce(site, method, path, body, cred, timeoutMs, fetchImpl);
  }
  if (gate && kind) { try { await gate.record(site, kind.type, kind.subject, outcomeOf(r), r.http); } catch { /* ignore */ } }
  return r;
}

async function callSiteOnce(site: string, method: 'GET' | 'POST', path: string, body: string, cred: Credential, timeoutMs: number, fetchImpl: typeof fetch): Promise<SiteResult> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(`${site.replace(/\/+$/, '')}/wp-json${path}`, {
      method,
      headers: signedHeaders(method, path, body, cred),
      body: method === 'POST' ? body : undefined,
      redirect: 'manual',
      signal: ctl.signal,
    });
    const raw = await res.text();
    let json: any = null;
    try { json = raw ? JSON.parse(raw) : null; } catch { /* not JSON */ }
    const ok = res.status >= 200 && res.status < 300;
    const st = json && typeof json.status === 'string' ? json.status : '';
    const hp = json ? null : hostingProblem(res.status, raw);
    return {
      site, http: res.status, ok,
      status: ok ? (OK_STATUSES.includes(st) ? st : 'ok') : 'error',
      message: pickMessage(json, res.status, raw),
      body: json && typeof json === 'object' ? json : null,
      transient: !!(hp && hp.transient),
    };
  } catch (e: any) {
    const msg = e && e.name === 'AbortError' ? 'Timed out' : (e && e.cause && e.cause.code) || (e && e.message) || 'No response';
    return { site, http: 0, ok: false, status: 'error', message: String(msg), body: null };
  } finally {
    clearTimeout(timer);
  }
}

// Sites are sent in small batches so one hosting account is never hit by many requests at once: each batch is ONE main
// domain plus its subdomains (app. / site. first), at most BATCH_SIZE sites, e.g. crazyshots.co.in + app.crazyshots.co.in + site.crazyshots.co.in.
// Batches run one after another; the 3 calls inside a batch run together.
// Default 2 (was 3): WordPress sites on one hosting account run out of PHP workers / database connections quickly. NETWORK_BATCH_SIZE = 1..5.
export const BATCH_SIZE = Math.min(5, Math.max(1, Math.floor(Number(process.env.NETWORK_BATCH_SIZE)) || 2));
const SUB_ORDER = ['app', 'site', 'web', 'blog'];
const hostOf = (u: string) => u.trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').replace(/[\/?#].*$/, '');
const familyOf = (u: string) => hostOf(u).replace(/^(app|site|web|blog)\./, '');
const rankOf = (u: string) => { const h = hostOf(u); const sub = h === familyOf(u) ? '' : h.split('.')[0]; return sub === '' ? 0 : 1 + Math.max(0, SUB_ORDER.indexOf(sub)); };

export function siteBatches(sites: string[], size = BATCH_SIZE): string[][] {
  const fam = new Map<string, string[]>();
  for (const s of sites) { const f = familyOf(s); if (!fam.has(f)) fam.set(f, []); fam.get(f)!.push(s); }
  const out: string[][] = [];
  for (const list of fam.values()) {
    list.sort((a, b) => rankOf(a) - rankOf(b));
    for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  }
  return out;
}

// ---- Circuit breaker per hosting account ----
// When a site answers with a hosting-level failure (503, database down) even after its own retries, the rest of that account (the main
// domain and its app. / site. / web. / blog. subdomains) is left alone for NETWORK_PAUSE_MIN minutes (default 10) instead of being hit
// again. Those sites are reported as "paused" and picked up later by the automatic retry. A run for a single batch (a test) is never held back.
const PAUSE_MS = Math.max(1, Number(process.env.NETWORK_PAUSE_MIN) || 10) * 60 * 1000;
const pausedUntil = new Map<string, number>();
export const hostingFamily = familyOf;
export function pauseHosting(site: string, now = Date.now()) { pausedUntil.set(familyOf(site), now + PAUSE_MS); }
export function pausedUntilOf(site: string, now = Date.now()): number { const t = pausedUntil.get(familyOf(site)) || 0; return t > now ? t : 0; }
export function pausedHostings(now = Date.now()): { host: string; until: number }[] {
  return [...pausedUntil.entries()].filter(([, t]) => t > now).map(([host, until]) => ({ host, until }));
}
export function clearPauses() { pausedUntil.clear(); }

const pausedResult = (site: string, until: number): SiteResult => ({
  site, http: 0, ok: false, status: 'error', transient: true, paused: true, body: null,
  message: `Not sent: this hosting account answered with an error a moment ago, so it is left alone until ${new Date(until).toISOString().slice(11, 16)} UTC. It is retried automatically.`,
});

// The same request to many sites, one batch at a time (see siteBatches). onResult is called as each site answers.
export async function fanout(
  sites: string[], method: 'GET' | 'POST', path: string, body: string, cred: Credential,
  opts: { timeoutMs?: number; pauseMs?: number; fetchImpl?: typeof fetch; onResult?: (r: SiteResult) => Promise<void> | void } = {},
): Promise<SiteResult[]> {
  const out = new Map<string, SiteResult>();
  const batches = siteBatches(sites);
  const bulk = batches.length > 1;
  for (let b = 0; b < batches.length; b++) {
    let sent = 0;
    await Promise.all(batches[b].map(async (s) => {
      const until = bulk ? pausedUntilOf(s) : 0;
      let r: SiteResult;
      if (until) r = pausedResult(s, until);
      else { sent++; r = await callSite(s, method, path, body, cred, opts.timeoutMs, opts.fetchImpl); if (r.transient) pauseHosting(s); }
      out.set(s, r);
      if (opts.onResult) await opts.onResult(r);
    }));
    if (b < batches.length - 1 && sent) await sleep(opts.pauseMs ?? 1000);
  }
  return sites.map((s) => out.get(s) as SiteResult);
}
