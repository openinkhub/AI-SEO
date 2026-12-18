import { Credential, signedHeaders } from './network-signer';

export const NETWORK_PATHS = {
  accounts: '/openink/v1/accounts',
  ping: '/openink/v1/ping',
  profiles: '/openink/v1/business-profiles',
  authors: '/openink/v1/authors',
  keys: '/openink/v1/api-keys',
  articles: '/openink/v1/articles',
  settings: '/openink/v1/settings',
};

export interface SiteResult {
  site: string;
  http: number;
  ok: boolean;
  status: string; // created | exists | ok | removed | kept | error
  message: string;
  body: Record<string, any> | null;
}

const OK_STATUSES = ['created', 'exists', 'ok', 'removed', 'kept', 'updated', 'unpublished', 'deleted', 'unchanged'];

function pickMessage(json: any, http: number, raw: string): string {
  if (json && typeof json === 'object') {
    if (typeof json.message === 'string' && json.message) return json.message;
    if (Array.isArray(json.notes) && json.notes.length) return json.notes.join(' ');
    if (json.data && Array.isArray(json.data.errors)) return json.data.errors.join('; ');
    if (Array.isArray(json.errors)) return json.errors.map((e: unknown) => String(e)).join('; ');
  }
  // A JSON answer without a message is never echoed (it can carry a publishing key); only a non-JSON body is.
  if (json && typeof json === 'object') return typeof json.status === 'string' && json.status ? json.status : `HTTP ${http}`;
  return raw ? raw.slice(0, 200) : `HTTP ${http}`;
}

// One signed request to one site. A fresh signature per site (its own timestamp).
export async function callSite(site: string, method: 'GET' | 'POST', path: string, body: string, cred: Credential, timeoutMs = 45000, fetchImpl: typeof fetch = fetch): Promise<SiteResult> {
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
    return {
      site, http: res.status, ok,
      status: ok ? (OK_STATUSES.includes(st) ? st : 'ok') : 'error',
      message: pickMessage(json, res.status, raw),
      body: json && typeof json === 'object' ? json : null,
    };
  } catch (e: any) {
    const msg = e && e.name === 'AbortError' ? 'Timed out' : (e && e.cause && e.cause.code) || (e && e.message) || 'No response';
    return { site, http: 0, ok: false, status: 'error', message: String(msg), body: null };
  } finally {
    clearTimeout(timer);
  }
}

// Sites are sent in small batches so one hosting account is never hit by many requests at once: each batch is ONE main
// domain plus its subdomains (app. / site. first), at most 3 sites, e.g. crazyshots.in + app.crazyshots.in + site.crazyshots.in.
// Batches run one after another; the 3 calls inside a batch run together.
export const BATCH_SIZE = 3;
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

// The same request to many sites, one batch at a time (see siteBatches). onResult is called as each site answers.
export async function fanout(
  sites: string[], method: 'GET' | 'POST', path: string, body: string, cred: Credential,
  opts: { timeoutMs?: number; pauseMs?: number; fetchImpl?: typeof fetch; onResult?: (r: SiteResult) => Promise<void> | void } = {},
): Promise<SiteResult[]> {
  const out = new Map<string, SiteResult>();
  const batches = siteBatches(sites);
  for (let b = 0; b < batches.length; b++) {
    await Promise.all(batches[b].map(async (s) => {
      const r = await callSite(s, method, path, body, cred, opts.timeoutMs, opts.fetchImpl);
      out.set(s, r);
      if (opts.onResult) await opts.onResult(r);
    }));
    if (b < batches.length - 1) await new Promise((r) => setTimeout(r, opts.pauseMs ?? 250));
  }
  return sites.map((s) => out.get(s) as SiteResult);
}
