// Built-in on-page SEO metrics for a guest post (Layer 31). Pure functions: no network, no API key.
// Each check says what was measured, whether it passes and what to change. The score is the weighted share of passed checks.
export interface SeoInput { title: string; seoTitle?: string | null; metaDescription?: string | null; keyword?: string | null; content: string; targetHost?: string | null }
export interface SeoCheck { key: string; label: string; value: string; pass: boolean; weight: number; hint: string }
export interface SeoMetrics {
  score: number; grade: 'A' | 'B' | 'C' | 'D';
  words: number; readingMinutes: number; keywordCount: number; keywordDensity: number; readingEase: number;
  h2: number; h3: number; images: number; imagesNoAlt: number; externalLinks: number; targetLinks: number;
  checks: SeoCheck[];
}

const text = (html: string) => html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9\u0900-\u097f\s]/g, ' ').replace(/\s+/g, ' ').trim();
const host = (u: string) => u.trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').replace(/[\/?#].*$/, '');

function syllables(w: string): number {
  const s = w.toLowerCase().replace(/[^a-z]/g, '');
  if (!s) return 0;
  if (s.length <= 3) return 1;
  const m = s.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '').match(/[aeiouy]{1,2}/g);
  return Math.max(1, m ? m.length : 1);
}

export function analyzeSeo(i: SeoInput): SeoMetrics {
  const html = i.content || '';
  const plain = text(html);
  const wordsArr = plain ? plain.split(' ').filter(Boolean) : [];
  const words = wordsArr.length;
  const kw = norm(i.keyword || '');
  const nPlain = norm(plain);
  const kwCount = kw ? (nPlain.match(new RegExp(`(?:^| )${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?= |$)`, 'g')) || []).length : 0;
  const kwWords = kw ? kw.split(' ').length : 0;
  const density = words && kw ? Math.round(((kwCount * kwWords) / words) * 1000) / 10 : 0;

  const sentences = plain.split(/[.!?]+\s/).map((s) => s.trim()).filter((s) => s.split(' ').length > 2);
  const avgSent = sentences.length ? words / sentences.length : words;
  const syl = wordsArr.reduce((a, w) => a + syllables(w), 0);
  const ease = words && sentences.length ? Math.round(206.835 - 1.015 * avgSent - 84.6 * (syl / words)) : 0;

  const hs = (n: number) => [...html.matchAll(new RegExp(`<h${n}[^>]*>([\\s\\S]*?)</h${n}>`, 'gi'))].map((m) => text(m[1]));
  const h1 = hs(1), h2 = hs(2), h3 = hs(3);
  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]);
  const noAlt = imgs.filter((t) => !/\balt\s*=\s*["'][^"']+["']/i.test(t)).length;
  const links = [...html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>/gi)].map((m) => m[1]).filter((h) => /^https?:\/\//i.test(h));
  const th = i.targetHost ? host(i.targetHost) : '';
  const targetLinks = th ? links.filter((h) => host(h) === th || host(h).endsWith('.' + th)).length : 0;
  const external = links.length - targetLinks; // links to other websites (the customer's own page is counted separately)
  const firstChunk = norm(wordsArr.slice(0, 100).join(' '));
  const st = (i.seoTitle || i.title || '').trim();
  const md = (i.metaDescription || '').trim();
  const headingsText = norm([...h2, ...h3].join(' '));

  const checks: SeoCheck[] = [];
  const add = (key: string, label: string, value: string, pass: boolean, weight: number, hint: string) => checks.push({ key, label, value, pass, weight, hint: pass ? '' : hint });
  add('words', 'Length', `${words} words`, words >= 800, 12, 'At least 800 words are required, FAQ included.');
  add('title_len', 'SEO title length', `${st.length} chars`, st.length >= 30 && st.length <= 60, 8, 'Keep the SEO title between 30 and 60 characters.');
  add('meta_len', 'Meta description length', `${md.length} chars`, md.length >= 120 && md.length <= 160, 8, 'Write a meta description of 120-160 characters.');
  if (kw) {
    add('kw_title', 'Keyword in title', norm(st).includes(kw) ? 'yes' : 'no', norm(st).includes(kw), 10, 'Put the target keyword in the SEO title.');
    add('kw_meta', 'Keyword in meta description', norm(md).includes(kw) ? 'yes' : 'no', norm(md).includes(kw), 6, 'Use the target keyword in the meta description.');
    add('kw_intro', 'Keyword in first 100 words', firstChunk.includes(kw) ? 'yes' : 'no', firstChunk.includes(kw), 8, 'Mention the keyword in the opening paragraph.');
    add('kw_heading', 'Keyword in a subheading', headingsText.includes(kw) ? 'yes' : 'no', headingsText.includes(kw), 6, 'Use the keyword in at least one H2/H3.');
    add('kw_density', 'Keyword density', `${density}% (${kwCount}x)`, density >= 0.5 && density <= 2.5, 8, density < 0.5 ? 'Use the keyword a few more times, naturally.' : 'The keyword is over-used; keep density under 2.5%.');
  } else add('kw', 'Target keyword', 'missing', false, 20, 'Add a target keyword.');
  add('h1', 'No H1 inside the body', h1.length ? `${h1.length} found` : 'ok', h1.length === 0, 4, 'The post title is already the H1; remove H1 tags from the body.');
  add('h2', 'Subheadings (H2)', `${h2.length} H2, ${h3.length} H3`, h2.length >= 2, 8, 'Add at least two H2 subheadings.');
  add('img', 'Image alt text', imgs.length ? `${imgs.length - noAlt}/${imgs.length} with alt` : 'no images', imgs.length === 0 || noAlt === 0, 4, 'Every image needs descriptive alt text.');
  if (th) add('backlink', `Links to ${th} (max 1)`, `${targetLinks} link(s)`, targetLinks === 1, 10, targetLinks > 1 ? 'Only 1 inbound link to the customer\'s website is allowed per article: keep one, remove the others in Word.' : 'Add 1 link to the customer\'s website (this is the backlink).');
  add('external', 'External links to other websites (1-2, max 2)', `${external} link(s)`, external >= 1 && external <= 2, 4, external > 2 ? 'At most 2 outbound links are allowed per article: keep the best two, remove the others in Word.' : 'Add 1 useful external link.');
  add('ease', 'Readability (Flesch)', `${ease}`, ease >= 50, 8, 'Use shorter sentences and simpler words.');
  add('sentence', 'Average sentence length', `${Math.round(avgSent)} words`, avgSent <= 22, 4, 'Keep sentences under about 22 words.');

  const total = checks.reduce((a, c) => a + c.weight, 0);
  const got = checks.reduce((a, c) => a + (c.pass ? c.weight : 0), 0);
  const score = total ? Math.round((got / total) * 100) : 0;
  return {
    score, grade: score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 50 ? 'C' : 'D',
    words, readingMinutes: Math.max(1, Math.round(words / 220)), keywordCount: kwCount, keywordDensity: density, readingEase: ease,
    h2: h2.length, h3: h3.length, images: imgs.length, imagesNoAlt: noAlt, externalLinks: external, targetLinks, checks,
  };
}

// Light check of the live page after publishing: it answers, has the title, and still carries the backlink.
export async function checkLivePage(url: string, expectTitle: string, targetHost?: string | null): Promise<{ http: number; titleFound: boolean; backlink: boolean | null; canonical: boolean; metaDescription: boolean; checkedAt: string }> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 20000);
  const base = { http: 0, titleFound: false, backlink: null as boolean | null, canonical: false, metaDescription: false, checkedAt: new Date().toISOString() };
  try {
    const res = await fetch(url, { signal: ctl.signal, redirect: 'follow', headers: { 'User-Agent': 'OpeninkHub-SEO-Check/1.0' } });
    const html = (await res.text()).slice(0, 1500000);
    const th = targetHost ? host(targetHost) : '';
    const links = [...html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["']/gi)].map((m) => host(m[1]));
    return {
      ...base, http: res.status,
      titleFound: norm(text(html)).includes(norm(expectTitle).slice(0, 40)),
      backlink: th ? links.some((h) => h === th || h.endsWith('.' + th)) : null,
      canonical: /<link[^>]+rel=["']canonical["']/i.test(html),
      metaDescription: /<meta[^>]+name=["']description["'][^>]+content=["'][^"']{20,}/i.test(html),
    };
  } catch { return base; } finally { clearTimeout(timer); }
}
