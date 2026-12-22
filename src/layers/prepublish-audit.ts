// Pre-publish audit of a guest post (Layers 31-34): every item of the "Website Architecture" audit list that can be measured BEFORE the article
// is published, with the same thresholds the sites' own audit uses (plugin 4.18.21 reports). Fixed rules only, no AI.
// Items that depend on the live page (canonical, Open Graph, schema, speed, Core Web Vitals, indexing ...) are listed as "checked by the site after publishing".
import { fetchPage, pool } from '../audits/sources/crawl-http';

export type AuditStatus = 'pass' | 'warn' | 'fail' | 'info';
export interface AuditItem { key: string; group: string; label: string; status: AuditStatus; detail: string }
export interface AuditResult { at: string; score: number; counts: { pass: number; warn: number; fail: number; info: number }; items: AuditItem[]; afterPublish: string[] }

import { AUDIT_SETTINGS, profileOf } from './audit-settings';

export interface AuditInput {
  type?: string | null; // ArticleType: guest_post (default), backlink_1000, website_blog, seo_blog, article
  title: string; seoTitle?: string | null; metaDescription?: string | null; keyword?: string | null; secondary?: string | null; content: string;
  targetHost?: string | null; targetUrl?: string | null; outboundUrl?: string | null; sourceName?: string | null;
  imageUrl?: string | null; imageAlt?: string | null; aeo?: string | null; faq?: { q: string; a: string }[] | null; wordTarget?: number | null;
  others?: { site: string; title: string; metaDescription: string; content: string }[];
}

// Checked by the guest site once the article is live (not possible before).
export const AFTER_PUBLISH = [
  'Canonical URL', 'Open Graph tags', 'Breadcrumbs', 'Schema markup / structured data', 'Mobile UX', 'Page speed', 'Core Web Vitals (LCP, INP, CLS)',
  'Image lazy loading', 'Unused CSS/JS', 'JavaScript rendering', 'Security headers', 'Indexability and Google indexing', 'Submit to LLM (llms.txt, IndexNow)',
  'Conversion tracking', 'Contact information / NAP (the customer\'s own site)', 'Content freshness date',
];

const text = (html: string) => html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#?\w+;/g, ' ').replace(/\s+/g, ' ').trim();
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9\u0900-\u097f\s]/g, ' ').replace(/\s+/g, ' ').trim();
const host = (u: string) => u.trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').replace(/[\/?#].*$/, '');
const wc = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);
const STOP = new Set(['a', 'an', 'the', 'in', 'of', 'to', 'for', 'and', 'or', 'on', 'at', 'with', 'is', 'are', 'how', 'what', 'why', 'when', 'your', 'you']);
const tokens = (s: string) => norm(s).split(' ').filter((w) => w && !STOP.has(w));

function syllables(w: string): number {
  const s = w.toLowerCase().replace(/[^a-z]/g, '');
  if (!s) return 0;
  if (s.length <= 3) return 1;
  const m = s.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '').match(/[aeiouy]{1,2}/g);
  return Math.max(1, m ? m.length : 1);
}

const TRANSITIONS = ['also', 'but', 'because', 'so', 'then', 'first', 'second', 'third', 'finally', 'lastly', 'next', 'however', 'therefore', 'thus', 'hence', 'moreover', 'furthermore',
  'additionally', 'consequently', 'meanwhile', 'instead', 'otherwise', 'similarly', 'likewise', 'besides', 'overall', 'although', 'though', 'while', 'whereas', 'for example', 'for instance',
  'in addition', 'as a result', 'in fact', 'in short', 'in contrast', 'on the other hand', 'in other words', 'for this reason', 'that is why', 'in conclusion', 'above all', 'even though',
  'as well as', 'of course', 'specifically', 'especially', 'particularly', 'generally', 'usually', 'typically', 'most importantly', 'at the same time', 'not only', 'rather'];
const TRANS_RE = new RegExp(`(?:^|[^a-z])(?:${TRANSITIONS.map((t) => t.replace(/ /g, '\\s+')).join('|')})(?![a-z])`, 'i');
const PASSIVE_RE = /\b(?:is|are|was|were|be|been|being)\s+(?:\w+ly\s+)?(?:\w{3,}ed|known|made|done|given|seen|shown|taken|found|built|held|kept|set|put|cut|left|told|called|based|born|chosen|written|broken|driven|worn|hidden|begun|spoken)\b/i;
const CTA_RE = /\b(book|call|contact|visit|schedule|consult|enquire|inquire|appointment|speak to|talk to|get in touch|learn more|find out|reach out|check|explore|start|ask your|see a|meet)\b/i;
const GENERIC_ANCHOR = /^(click here|here|read more|learn more|link|this link|this page|website|more|this)$/i;
const AUTH_HOST = /(\.gov(\.[a-z]{2})?|\.edu(\.[a-z]{2})?|\.ac\.[a-z]{2}|\.nic\.in|\.org(\.[a-z]{2})?|who\.int|nih\.gov|wikipedia\.org|nhs\.uk|mayoclinic|clevelandclinic|medlineplus|cdc\.gov|iso\.org|bis\.gov\.in)$/i;

function sentencesOf(plain: string): string[] { return plain.split(/(?<=[.!?])\s+(?=[A-Z0-9“"'])/).map((s) => s.trim()).filter((s) => wc(s) > 2); }

// ---- Pure checks (no network) ----
export function prePublishChecks(i: AuditInput): AuditItem[] {
  const out: AuditItem[] = [];
  const P = profileOf(i.type);
  const S = { ...AUDIT_SETTINGS, ...(P.settings || {}) };
  const add = (key: string, group: string, label: string, status: AuditStatus, detail: string) => out.push({ key, group, label, status, detail });
  const html = i.content || '';
  const plain = text(html);
  const words = wc(plain);
  const kw = norm(i.keyword || '');
  const kwTok = tokens(i.keyword || '');
  const st = (i.seoTitle || i.title || '').trim();
  const md = (i.metaDescription || '').trim();
  const hs = (n: number) => [...html.matchAll(new RegExp(`<h${n}[^>]*>([\\s\\S]*?)</h${n}>`, 'gi'))].map((m) => text(m[1]));
  const h1b = hs(1), h2 = hs(2), h3 = hs(3);
  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]);
  const sentences = sentencesOf(plain);
  const wordsArr = plain.split(/\s+/).filter(Boolean);

  // Title and meta
  add('title_kw', 'Title & meta', 'SEO title has the primary keyword', kw && norm(st).includes(kw) ? 'pass' : 'fail', kw ? (norm(st).includes(kw) ? `"${st}"` : `"${st}" does not contain "${i.keyword}".`) : 'No target keyword.');
  add('title_len', 'Title & meta', `SEO title length (${S.titleMin}-${S.titleMax})`, st.length >= S.titleMin && st.length <= S.titleMax ? 'pass' : 'warn', `${st.length} characters.`);
  const t = (i.title || '').trim();
  add('page_name', 'Title & meta', `Page name / H1 (up to ${S.pageNameMax} characters, keyword included)`, t.length <= S.pageNameMax && kw && norm(t).includes(kw) ? 'pass' : 'warn',
    `${t.length} characters${kw && !norm(t).includes(kw) ? '; the keyword is not in the page name' : ''}${t.length > S.pageNameMax ? '; shorten it (the site audit flags long page names)' : ''}.`);
  add('meta_exists', 'Title & meta', `Meta description exists (${S.metaMin}-${S.metaMax})`, md.length >= S.metaMin && md.length <= S.metaMax ? 'pass' : md ? 'warn' : 'fail', md ? `${md.length} characters.` : 'Missing.');
  add('meta_kw', 'Title & meta', 'Meta description has the primary keyword', kw && norm(md).includes(kw) ? 'pass' : 'warn', kw && norm(md).includes(kw) ? 'Yes.' : 'Use the keyword in the description.');
  add('meta_cta', 'Title & meta', 'Meta description has a call to action', CTA_RE.test(md) || /\b(learn|discover|read|know|understand|see)\b/i.test(md) ? 'pass' : 'warn', 'Add an action word (learn, discover, find out, book ...).');
  const dup = (i.others || []).find((o) => md && o.metaDescription && norm(o.metaDescription) === norm(md));
  add('meta_unique', 'Title & meta', 'Meta description is unique', dup ? 'fail' : 'pass', dup ? `Same description as the blog on ${dup.site.replace(/^https?:\/\//, '')}.` : `Unique among ${P.duplicateOf}.`);

  // Headings
  add('h1_body', 'Headings', 'One clear H1 (the post title); none inside the body', h1b.length === 0 ? 'pass' : 'fail', h1b.length ? `${h1b.length} H1 tag(s) in the body.` : 'The title is the only H1.');
  const order = [...html.matchAll(/<h([1-6])\b/gi)].map((m) => Number(m[1]));
  let skip = false; for (let k = 1; k < order.length; k++) if (order[k] > order[k - 1] + 1) skip = true;
  const firstH = order[0];
  add('h_order', 'Headings', 'H2/H3 hierarchy is logical', !skip && (firstH === undefined || firstH === 2) ? 'pass' : 'warn', skip ? 'A heading level is skipped (for example H2 then H4).' : firstH && firstH !== 2 ? 'The first heading should be an H2.' : `${h2.length} H2, ${h3.length} H3.`);
  add('h2_count', 'Headings', `Enough subheadings (about one per ${S.h2PerWords} words)`, h2.length >= Math.max(2, Math.floor(words / S.h2PerWords) - 1) ? 'pass' : 'warn', `${h2.length} H2 for ${words} words.`);
  const headText = norm([...h2, ...h3].join(' '));
  add('kw_heading', 'Headings', 'Keyword in a subheading', kw && headText.includes(kw) ? 'pass' : 'warn', kw && headText.includes(kw) ? 'Yes.' : 'Use the keyword in one H2/H3.');

  // Keyword
  const nPlain = norm(plain);
  const kwCount = kw ? (nPlain.match(new RegExp(`(?:^| )${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?= |$)`, 'g')) || []).length : 0;
  const density = words && kw ? Math.round(((kwCount * kw.split(' ').length) / words) * 1000) / 10 : 0;
  add('kw_intro', 'Keyword', `Primary keyword in the introduction (first ${S.kwIntroWords} words)`, kw && norm(wordsArr.slice(0, S.kwIntroWords).join(' ')).includes(kw) ? 'pass' : 'fail', 'Mention the keyword in the opening paragraph.');
  add('kw_density', 'Keyword', `Keyword used without stuffing (${S.densityMin}-${S.densityMax}%)`, density >= S.densityMin && density <= S.densityMax ? 'pass' : 'warn', `${density}% (${kwCount}x).`);
  const sec = norm(i.secondary || '');
  add('kw_secondary', 'Keyword', 'Secondary / semantic keyword included', sec ? (nPlain.includes(sec) ? 'pass' : 'warn') : 'info', sec ? (nPlain.includes(sec) ? `"${i.secondary}" is used.` : `"${i.secondary}" is not in the text.`) : 'No secondary keyword in the sheet.');

  // Content depth and style
  const target = i.wordTarget || 0;
  add('depth', 'Content', `Adequate depth (${S.minWords}+ words, planned length reached)`, words >= S.minWords && (!target || words >= target * S.plannedShare) ? 'pass' : 'warn', `${words} words${target ? ` (planned ${target})` : ''}.`);
  const paras = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => wc(text(m[1]))).filter((n) => n > 0);
  const longP = paras.filter((n) => n > S.paraMax).length;
  add('paragraphs', 'Content', 'Short paragraphs, scannable (lists or subheadings)', longP === 0 ? 'pass' : 'warn', `${paras.length} paragraphs${longP ? `, ${longP} over ${S.paraMax} words` : ''}${/<(ul|ol)\b/i.test(html) ? ', has a list' : ''}.`);
  const longS = sentences.filter((s) => wc(s) > S.longSentenceWords).length;
  const longPct = sentences.length ? Math.round((longS / sentences.length) * 100) : 0;
  add('sentence_len', 'Content', `Sentence length (up to ${S.longSentenceMaxPct}% of sentences over ${S.longSentenceWords} words)`, longPct <= S.longSentenceMaxPct ? 'pass' : 'warn', `${longPct}% of sentences are over ${S.longSentenceWords} words.`);
  const syl = wordsArr.reduce((a, w) => a + syllables(w), 0);
  const avgSent = sentences.length ? words / sentences.length : words;
  const ease = words && sentences.length ? Math.round(206.835 - 1.015 * avgSent - 84.6 * (syl / words)) : 0;
  add('readability', 'Content', `Readability (Flesch ${S.fleschMin}+)`, ease >= S.fleschMin ? 'pass' : 'warn', `Flesch reading ease ${ease}.`);
  const complex = words ? Math.round((wordsArr.filter((w) => syllables(w) >= 3).length / words) * 100) : 0;
  add('word_complexity', 'Content', `Word complexity (up to ${S.complexMaxPct}% of words with 3+ syllables)`, complex <= S.complexMaxPct ? 'pass' : 'warn', `${complex}% of words have 3+ syllables.`);
  const trans = sentences.length ? Math.round((sentences.filter((s) => TRANS_RE.test(s)).length / sentences.length) * 100) : 0;
  add('transitions', 'Content', `Transition words (${S.transitionMinPct}%+ of sentences)`, trans >= S.transitionMinPct ? 'pass' : 'warn', `Transition words in ${trans}% of sentences (estimate).`);
  const passive = sentences.length ? Math.round((sentences.filter((s) => PASSIVE_RE.test(s)).length / sentences.length) * 100) : 0;
  add('passive', 'Content', `Passive voice (up to ${S.passiveMaxPct}% of sentences)`, passive <= S.passiveMaxPct ? 'pass' : 'warn', `Passive voice in about ${passive}% of sentences (estimate).`);
  let run = 1, worst = 1, runWord = '';
  for (let k = 1; k < sentences.length; k++) {
    const a = norm(sentences[k - 1]).split(' ')[0], b = norm(sentences[k]).split(' ')[0];
    run = a && a === b ? run + 1 : 1; if (run > worst) { worst = run; runWord = b; }
  }
  add('consecutive', 'Content', `No ${S.sameStartMax} sentences in a row start with the same word`, worst < S.sameStartMax ? 'pass' : 'warn', worst >= S.sameStartMax ? `${worst} sentences in a row start with "${runWord}".` : 'Good variety.');
  const tail = norm(plain.split(/\s+/).slice(-S.ctaTailWords).join(' '));
  add('cta', 'Content', 'Call to action near the end', CTA_RE.test(tail) ? 'pass' : 'warn', 'Close with a clear next step (book, call, visit, contact ...).');

  // Search intent (estimate)
  const kt = norm(`${i.keyword || ''} ${i.title || ''}`);
  const commercial = /\b(best|top|cost|price|near me|hospital|doctor|clinic|surgeon|specialist|services?|buy|compare|vs|review)\b/.test(kt);
  const howto = h2.some((h) => /^(how|steps?|step \d)/i.test(h)) || /\bhow to\b/i.test(i.title || '');
  const info = /\b(what|why|symptoms?|causes?|guide|tips|meaning|types|signs)\b/.test(kt);
  const intentWant = commercial ? 'commercial' : info ? 'informational' : 'informational';
  const bodyIntent = howto && !commercial ? 'how-to' : /\b(choose|compare|cost|price|book|appointment|best)\b/i.test(plain) ? 'commercial' : 'informational';
  add('intent', 'Search intent', 'Content matches the search intent (estimate)', intentWant === 'commercial' && bodyIntent === 'how-to' ? 'warn' : 'pass',
    `Keyword/title suggest ${intentWant}; the article reads as ${bodyIntent}.`);

  // Links
  const links = [...html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)].map((m) => ({ href: m[1], anchor: text(m[2]) })).filter((l) => /^https?:\/\//i.test(l.href));
  const th = i.targetHost ? host(i.targetHost) : '';
  const tl = th ? links.filter((l) => host(l.href) === th || host(l.href).endsWith('.' + th)) : [];
  const ext = links.filter((l) => !tl.includes(l));
  if (P.strictLinks) {
    add('link_target', 'Links', `Exactly ${S.targetLinks} link to the customer's page`, tl.length === S.targetLinks ? 'pass' : 'fail', `${tl.length} link(s).`);
    add('link_external', 'Links', `Exactly ${S.externalLinks} external reference`, ext.length === S.externalLinks ? 'pass' : 'fail', `${ext.length} external link(s).`);
  } else {
    add('link_target', 'Links', 'At least 1 internal link to another page of the site', tl.length >= 1 ? 'pass' : 'warn', `${tl.length} internal link(s).`);
    add('link_external', 'Links', 'At least 1 external reference', ext.length >= 1 ? 'pass' : 'warn', `${ext.length} external link(s).`);
  }
  const bad = links.filter((l) => GENERIC_ANCHOR.test(l.anchor) || wc(l.anchor) > 8 || !l.anchor);
  add('anchor', 'Links', 'Descriptive anchor text', bad.length === 0 ? 'pass' : 'warn', bad.length ? `Anchor not descriptive: "${bad[0].anchor || '(empty)'}".` : links.map((l) => `"${l.anchor}"`).join(', ') || 'No links.');
  const headingHtml = [...html.matchAll(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi)].map((m) => m[1]);
  const inHeading = headingHtml.filter((h) => /<a\b/i.test(h));
  add('contextual', 'Links', 'Links sit inside the text (not in headings)', inHeading.length === 0 ? 'pass' : 'warn', inHeading.length ? 'A link is inside a heading.' : 'Yes.');
  const eh = ext[0] ? host(ext[0].href) : '';
  add('authority', 'Links', 'External reference is an authoritative source', !ext.length ? 'warn' : AUTH_HOST.test(eh) ? 'pass' : 'info', ext.length ? `${eh}${AUTH_HOST.test(eh) ? ' (authoritative)' : ': check that it is a trusted source'}.` : 'No external reference.');
  const sn = (i.sourceName || '').trim();
  add('source_named', 'Trust (E-E-A-T)', 'Source named in the text', sn ? (norm(plain).includes(norm(sn).slice(0, 30)) ? 'pass' : 'warn') : 'info', sn ? `"${sn}".` : 'No source name in the sheet.');

  // Images
  const alt = (i.imageAlt || '').trim();
  add('img_featured', 'Images', 'Featured image present', i.imageUrl ? 'pass' : 'fail', i.imageUrl ? 'Yes.' : 'Put a picture in the Word file.');
  add('img_alt', 'Images', 'Alt text is descriptive, not keyword-stuffed', alt && alt.length >= S.altMin && alt.length <= S.altMax && norm(alt) !== kw ? 'pass' : 'warn', alt ? `"${alt}" (${alt.length} characters).` : 'No alt text.');
  const inAlt = imgs.length - imgs.filter((x) => !/\balt\s*=\s*["'][^"']+["']/i.test(x)).length;
  add('img_alt_all', 'Images', 'All images in the text have alt text', inAlt === imgs.length ? 'pass' : 'fail', imgs.length ? `${inAlt}/${imgs.length} with alt.` : 'No images inside the text.');
  const nImg = imgs.length + (i.imageUrl ? 1 : 0);
  const per = nImg ? Math.round(words / nImg) : words;
  add('img_ratio', 'Images', `Text to image ratio (one image per 300-${S.imageWordsPer} words)`, per <= S.imageWordsPer ? 'pass' : 'warn', `${nImg} image(s), one per ${per} words.`);
  const file = (i.imageUrl || '').split('?')[0].split('/').pop() || '';
  const fileTok = norm(file.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]/g, ' '));
  add('img_file', 'Images', 'Image file name is descriptive', i.imageUrl ? (kwTok.some((w) => fileTok.includes(w)) ? 'pass' : 'warn') : 'info', i.imageUrl ? `${file} ${kwTok.some((w) => fileTok.includes(w)) ? '' : '(no keyword word in the name; fixed on the next upload of the Word file)'}`.trim() : '-');

  // FAQ / AI
  const faq = (i.faq || []).filter((f) => f.q && f.a);
  const okFaq = faq.filter((f) => /\?\s*$/.test(f.q.trim()) && wc(f.a) >= S.faqAnswerMin && wc(f.a) <= S.faqAnswerMax).length;
  add('faq', 'FAQ & AI', `FAQ: ${S.faqCount} questions, each with a ${S.faqAnswerMin}-${S.faqAnswerMax} word answer`, faq.length >= S.faqCount && okFaq === faq.length ? 'pass' : 'warn', `${faq.length} FAQ(s); ${okFaq} phrased as a question with a ${S.faqAnswerMin}-${S.faqAnswerMax} word answer.`);
  const aeo = wc(i.aeo || '');
  add('aeo', 'FAQ & AI', `Short direct answer (AI answer summary, ${S.aeoMin}-${S.aeoMax} words)`, aeo >= S.aeoMin && aeo <= S.aeoMax ? 'pass' : aeo ? 'warn' : 'fail', aeo ? `${aeo} words.` : 'Missing (AEO column in the sheet).');
  add('faq_block', 'FAQ & AI', 'FAQ block is in the article', /frequently asked/i.test(html) ? 'pass' : 'warn', /frequently asked/i.test(html) ? 'Yes.' : 'No FAQ heading found.');

  // URL (the site builds the address from the title)
  const slug = t.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9\s-]/g, '').trim().replace(/[\s-]+/g, '-');
  const slugOk = slug.length <= S.slugMax && kwTok.length > 0 && kwTok.every((w) => slug.includes(w));
  add('slug', 'URL', `Address is short and has the keyword (up to ${S.slugMax} characters)`, slugOk ? 'pass' : 'warn', `/${slug}/ (${slug.length} characters${kwTok.length && !kwTok.every((w) => slug.includes(w)) ? ', keyphrase not fully in it' : ''}). The site builds the address from the title: a shorter title gives a shorter address.`);
  add('slug_chars', 'URL', 'Lowercase and hyphens', /^[a-z0-9-]+$/.test(slug) ? 'pass' : 'warn', 'The site writes it in lowercase with hyphens.');

  // Duplicate content (against this customer's other posts)
  const shingles = (s: string) => { const w = norm(text(s)).split(' '); const set = new Set<string>(); for (let k = 0; k + 6 <= w.length; k += 2) set.add(w.slice(k, k + 6).join(' ')); return set; };
  const mine = shingles(html); let best = 0, bestSite = '';
  for (const o of i.others || []) {
    if (!o.content) continue; const other = shingles(o.content); if (!mine.size || !other.size) continue;
    let same = 0; for (const x of mine) if (other.has(x)) same++;
    const pct = Math.round((same / Math.min(mine.size, other.size)) * 100); if (pct > best) { best = pct; bestSite = o.site; }
  }
  add('duplicate', 'Uniqueness', `Not a duplicate of ${P.duplicateOf}`, best >= S.dupFailPct ? 'fail' : best >= S.dupWarnPct ? 'warn' : 'pass', best ? `Closest match shares ${best}% of its phrasing (${bestSite.replace(/^https?:\/\//, '')}).` : 'No overlap found.');
  add('original', 'Uniqueness', 'Originality against the web', 'info', 'Not measurable here. The site compares it with its own articles after publishing.');
  return out.filter((x) => !P.skip.includes(x.key));
}

// ---- Network checks: links alive, image size ----
export async function linkAndImageChecks(i: AuditInput): Promise<AuditItem[]> {
  const out: AuditItem[] = [];
  const urls = new Set<string>();
  for (const m of (i.content || '').matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["']/gi)) if (/^https?:\/\//i.test(m[1])) urls.add(m[1]);
  for (const u of [i.targetUrl, i.outboundUrl]) if (u && /^https?:\/\//i.test(u)) urls.add(u);
  const list = [...urls].slice(0, AUDIT_SETTINGS.linksToTest);
  const res = await pool(list, 4, async (u) => {
    let r = await fetchPage(u, { timeout: 10000, method: 'HEAD' }).catch(() => null);
    if (!r || r.status === 405 || r.status === 403 || r.status === 501) r = await fetchPage(u, { timeout: 12000, method: 'GET' }).catch(() => null);
    return { u, status: r?.status ?? 0 };
  });
  const broken = res.filter((r) => r.status >= 400);
  const silent = res.filter((r) => r.status === 0);
  out.push({ key: 'links_alive', group: 'Links', label: 'Broken links (every link answers)', status: broken.length ? 'fail' : silent.length ? 'warn' : 'pass',
    detail: broken.length ? broken.map((b) => `${b.u} (${b.status})`).join('; ') + (silent.length ? `; no answer: ${silent.map((b) => b.u).join('; ')}` : '')
      : silent.length ? `No answer (slow or blocking checks, try again): ${silent.map((b) => b.u).join('; ')}` : `${res.length} link(s) checked, all answer.` });
  if (i.imageUrl) {
    let kb: number | null = null;
    try { const r = await fetchPage(i.imageUrl, { timeout: 10000, method: 'HEAD' }); if (r && r.bytes > 0) kb = Math.round(r.bytes / 1024); } catch { /* unknown */ }
    out.push({ key: 'img_size', group: 'Images', label: `Image is compressed (${AUDIT_SETTINGS.imageMaxKb} KB or less)`, status: kb === null ? 'info' : kb <= AUDIT_SETTINGS.imageMaxKb ? 'pass' : 'warn', detail: kb === null ? 'Size could not be read.' : `${kb} KB.` });
  }
  return out;
}

export function summarize(items: AuditItem[]): AuditResult {
  const counts = { pass: 0, warn: 0, fail: 0, info: 0 };
  for (const x of items) counts[x.status]++;
  const scored = counts.pass + counts.warn + counts.fail;
  const score = scored ? Math.round(((counts.pass + counts.warn * 0.5) / scored) * 100) : 0;
  return { at: new Date().toISOString(), score, counts, items, afterPublish: AFTER_PUBLISH };
}
