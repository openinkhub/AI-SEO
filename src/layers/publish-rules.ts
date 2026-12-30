// The standing rule every article must meet before it is published, whatever the layer and even when the publisher says "publish anyway":
//  1. a graphic related to the post (the featured image; a Website Blog carries it inside the text) with alt text, and
//  2. at least 800 words in all, the FAQ included (the FAQ is part of the article text, so it counts).
// The SEO audit shows the same two rules (depth and alt-text checks in prepublish-audit.ts).
import { AUDIT_SETTINGS } from './audit-settings';

const text = (html: string) => html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#?\w+;/g, ' ').replace(/\s+/g, ' ').trim();
const wc = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

export const MIN_PUBLISH_WORDS = 800;

/** Standing link limit for a guest / backlink article: at most 1 inbound link (to the customer's page) and at most 2 outbound links (other websites). */
export const MAX_INBOUND_LINKS = 1;
export const MAX_OUTBOUND_LINKS = 2;
const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./i, '').toLowerCase(); } catch { return ''; } };
export function linkRuleProblems(html: string, targetUrl?: string | null): string[] {
  const th = hostOf(String(targetUrl || ''));
  if (!th) return [];
  const hrefs = [...String(html || '').matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>/gi)].map((m) => m[1]).filter((h) => /^https?:\/\//i.test(h));
  const inbound = hrefs.filter((h) => { const x = hostOf(h); return x === th || x.endsWith('.' + th); }).length;
  const outbound = hrefs.length - inbound;
  const out: string[] = [];
  if (inbound > MAX_INBOUND_LINKS) out.push(`The article has ${inbound} links to the customer's website; at most ${MAX_INBOUND_LINKS} inbound link is allowed.`);
  if (outbound > MAX_OUTBOUND_LINKS) out.push(`The article has ${outbound} outbound links to other websites; at most ${MAX_OUTBOUND_LINKS} are allowed.`);
  return out;
}

export interface RuleOpts {
  imageUrl?: string | null;
  imageAlt?: string | null;
  /** true: the picture sits inside the text (Website Blog), so the first https picture of the text is the graphic. */
  imageInText?: boolean;
}

const HTTPS = /^https:\/\/\S+$/i;
const attr = (tag: string, name: string): string => (new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"|\\b${name}\\s*=\\s*'([^']*)'`, 'i').exec(tag) || []).slice(1).find((x) => x !== undefined) || '';

export function articleRuleProblems(html: string, o: RuleOpts = {}): string[] {
  const problems: string[] = [];
  const body = String(html || '');
  const words = wc(text(body));
  if (words < MIN_PUBLISH_WORDS) problems.push(`The article has ${words} words; at least ${MIN_PUBLISH_WORDS} are required, FAQ included.`);
  let url = String(o.imageUrl || '').trim(), alt = String(o.imageAlt || '').trim();
  if ((!url || o.imageInText) && !HTTPS.test(url)) {
    const img = (body.match(/<img\b[^>]*>/gi) || []).find((t) => HTTPS.test(attr(t, 'src').trim()));
    if (img) { url = attr(img, 'src').trim(); alt = alt || attr(img, 'alt').trim(); }
  }
  if (!HTTPS.test(url)) problems.push('A graphic related to the post is required (an https picture' + (o.imageInText ? ' inside the text' : ' as the featured image') + ').');
  else if (alt.length < AUDIT_SETTINGS.altMin) problems.push(`The graphic needs alt text describing it (at least ${AUDIT_SETTINGS.altMin} characters).`);
  return problems;
}
