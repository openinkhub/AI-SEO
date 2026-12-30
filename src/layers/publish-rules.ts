// The standing rule every article must meet before it is published, whatever the layer and even when the publisher says "publish anyway":
//  1. a graphic related to the post (the featured image; a Website Blog carries it inside the text) with alt text, and
//  2. at least 800 words in all, the FAQ included (the FAQ is part of the article text, so it counts).
// The SEO audit shows the same two rules (depth and alt-text checks in prepublish-audit.ts).
import { AUDIT_SETTINGS } from './audit-settings';

const text = (html: string) => html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#?\w+;/g, ' ').replace(/\s+/g, ' ').trim();
const wc = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

export const MIN_PUBLISH_WORDS = 800;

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
