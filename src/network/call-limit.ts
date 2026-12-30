import { AsyncLocalStorage } from 'async_hooks';
import { createHash } from 'crypto';
import { NETWORK_PATHS } from './network-paths';

// NETWORK CALL LIMIT (decided 2026-12-23): for every network call TYPE, a site is called at most ONCE A DAY for the same subject
// (the author / customer email, or the article ref, or the report item). Day = the business timezone (India), midnight to midnight.
//  - Types: ping, account, author, profile, profile-remove, keys, article-publish / -unpublish / -delete / -check / -status, settings,
//    settings-status, reports-list / -get / -recheck / -stats. Read-only calls count too.
//  - A call counts as soon as the plugin answered (2xx or a 4xx rejection). A hosting-level failure (502/503/504/429, timeout, no answer)
//    does not: it may be tried again the same day, up to MAX_TRIES tries a day.
//  - Over the limit the call is NOT sent; the result says "Daily limit" and the automatic retry is set for just after midnight.
//  - NETWORK_DAILY_LIMIT=off switches the whole rule off.
export const MAX_TRIES = 3;
export const REPORTS_PATH_LIMIT = '/openink/v1/reports';

export interface CallKind { type: string; subject: string }

const lower = (v: unknown): string => String(v ?? '').trim().toLowerCase();
const cut = (s: string): string => (s.length > 120 ? s.slice(0, 100) + createHash('sha1').update(s).digest('hex').slice(0, 16) : s);

// What kind of call is this, and about whom? (From the path and the signed body only.)
export function classify(method: string, path: string, body: string): CallKind {
  let j: any = {};
  try { j = body ? JSON.parse(body) : {}; } catch { j = {}; }
  if (!j || typeof j !== 'object') j = {};
  const email = lower(j.email);
  const P = NETWORK_PATHS;
  if (path === P.ping) return { type: 'ping', subject: '-' };
  if (path === P.accounts) return { type: 'account', subject: cut(email || '-') };
  if (path === P.authors) return { type: 'author', subject: cut(email || '-') };
  if (path === P.profiles) return { type: j.action === 'remove' ? 'profile-remove' : 'profile', subject: cut(email || '-') };
  if (path === P.keys) return { type: 'keys', subject: cut(email || '-') };
  if (path === P.articles) {
    const action = lower(j.action) || 'publish';
    if (action === 'status') return { type: 'article-status', subject: cut(lower(j.ref) || '-') };
    const type = j.check_only === true ? 'article-check' : `article-${action}`.slice(0, 40);
    return { type, subject: cut(`${email}|${lower(j.ref)}`) };
  }
  if (path === P.settings) {
    const empty = !j.settings || (typeof j.settings === 'object' && Object.keys(j.settings).length === 0);
    return { type: empty ? 'settings-status' : 'settings', subject: '-' };
  }
  if (path === REPORTS_PATH_LIMIT) {
    const mode = lower(j.mode) || 'list';
    // list / stats: once a day per site. get / recheck: once a day per report item.
    if (mode === 'get' || mode === 'recheck') return { type: `reports-${mode}`, subject: cut(`${lower(j.type)}:${j.id}`) };
    return { type: `reports-${mode}`.slice(0, 40), subject: '-' };
  }
  return { type: cut(path.replace(/^\/+/, '').replace(/[^a-z0-9]+/gi, '-')).slice(0, 40), subject: createHash('sha1').update(body || '').digest('hex').slice(0, 16) };
}

// Seconds since local midnight in the business timezone.
export function secondsIntoDay(now = new Date(), tz = process.env.APP_TIMEZONE || 'Asia/Kolkata'): number {
  const t = now.toLocaleString('sv-SE', { timeZone: tz }); // YYYY-MM-DD HH:mm:ss
  const [h, m, s] = t.slice(11, 19).split(':').map(Number);
  return h * 3600 + m * 60 + s;
}
export const dayOf = (now = new Date(), tz = process.env.APP_TIMEZONE || 'Asia/Kolkata'): string => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(now);
// The first moment the next day's call is allowed: midnight + 10 minutes (so a run that starts exactly at midnight is not early).
export function nextAllowedAt(now = new Date()): number { return now.getTime() + (86400 - secondsIntoDay(now) + 600) * 1000; }

export interface DayRow { done: number; tries: number }
export interface Decision { block: boolean; reason?: string; retryAt?: number }
export function decide(row: DayRow | null | undefined, type: string, now = new Date()): Decision {
  if (!row) return { block: false };
  if (row.done > 0) return { block: true, retryAt: nextAllowedAt(now), reason: `Daily limit: the "${type}" call was already made for this site today. The next one is allowed after midnight (India time).` };
  if (row.tries >= MAX_TRIES) return { block: true, retryAt: nextAllowedAt(now), reason: `Daily limit: the "${type}" call failed ${MAX_TRIES} times today because the hosting did not answer. It is tried again after midnight (India time).` };
  return { block: false };
}

// What an answer means for the day's count.
export function outcomeOf(r: { http: number; transient?: boolean }): 'done' | 'failed' {
  return r.http > 0 && !r.transient ? 'done' : 'failed';
}

export interface CallGate {
  check(site: string, type: string, subject: string): Promise<Decision>;
  record(site: string, type: string, subject: string, outcome: 'done' | 'failed', http: number): Promise<void>;
}
let gate: CallGate | null = null;
export const setCallGate = (g: CallGate | null) => { gate = g; };
// An admin button the owner pressed on purpose (e.g. Email Marketing "Re-run SEO audit", 5 links) may call the sites again the same day: everything started inside
// runUnlimited (including its timers) skips the once-a-day rule, and those calls are not counted. Nothing else changes.
const unlimited = new AsyncLocalStorage<boolean>();
export const runUnlimited = <T>(fn: () => Promise<T>): Promise<T> => unlimited.run(true, fn);
export const getCallGate = (): CallGate | null => ((process.env.NETWORK_DAILY_LIMIT || '').toLowerCase() === 'off' || unlimited.getStore() ? null : gate);
