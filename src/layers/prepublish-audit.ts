// Pre-publish audit of an article (Guest Post layers 31-34 now; Backlinks 1000, Website Blogs, SEO Blogs and future Layers pass `type`).
// Every check carries the id(s) of the final checklist (audit-checklist.ts, 346 items) and the "Openink audit target" numbers (audit-settings.ts).
// Fixed rules only, no AI. Items that need the live page (canonical, Open Graph, schema, speed, accessibility, indexing ...) are the site's after publishing.
import { fetchPage, pool, isPublicHost } from '../audits/sources/crawl-http';
import { AUDIT_SETTINGS, profileOf } from './audit-settings';
import { CHECKLIST } from './audit-checklist';

export type AuditStatus = 'pass' | 'warn' | 'fail' | 'info';
export interface AuditItem { key: string; group: string; label: string; status: AuditStatus; detail: string; kpi?: string }
export interface AuditResult {
  at: string; score: number; counts: { pass: number; warn: number; fail: number; info: number }; items: AuditItem[];
  afterPublish: string[]; afterPublishTotal: number; manualTotal: number; checklistTotal: number; covered: number;
}

export interface AuditInput {
  type?: string | null; // ArticleType: guest_post (default), backlink_1000, website_blog, seo_blog, article
  slug?: string | null; // the address chosen in the sheet (guest posts move the post to it); without it the site builds the address from the title
  title: string; seoTitle?: string | null; metaDescription?: string | null; excerpt?: string | null; keyword?: string | null; secondary?: string | null; content: string;
  targetHost?: string | null; targetUrl?: string | null; outboundUrl?: string | null; sourceName?: string | null; nofollow?: boolean | null;
  imageUrl?: string | null; imageAlt?: string | null; aeo?: string | null; faq?: { q: string; a: string }[] | null; wordTarget?: number | null;
  others?: { site: string; title: string; metaDescription: string; content: string; keyword?: string | null; secondary?: string | null }[];
}

export const text = (html: string) => html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#?\w+;/g, ' ').replace(/\s+/g, ' ').trim();
export const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9\u0900-\u097f\s]/g, ' ').replace(/\s+/g, ' ').trim();
const host = (u: string) => u.trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').replace(/[\/?#].*$/, '');
export const wc = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);
const STOP = new Set(['a', 'an', 'the', 'in', 'of', 'to', 'for', 'and', 'or', 'on', 'at', 'with', 'is', 'are', 'how', 'what', 'why', 'when', 'your', 'you']);
const tokens = (s: string) => norm(s).split(' ').filter((w) => w && !STOP.has(w));

export function syllables(w: string): number {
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
export const TRANS_RE = new RegExp(`(?:^|[^a-z])(?:${TRANSITIONS.map((t) => t.replace(/ /g, '\\s+')).join('|')})(?![a-z])`, 'i');
export const PASSIVE_RE = /\b(?:is|are|was|were|be|been|being)\s+(?:\w+ly\s+)?(?:\w{3,}ed|known|made|done|given|seen|shown|taken|found|built|held|kept|set|put|cut|left|told|called|based|born|chosen|written|broken|driven|worn|hidden|begun|spoken)\b/i;
const CTA_RE = /\b(book|call|contact|visit|schedule|consult|enquire|inquire|appointment|speak to|talk to|get in touch|learn more|find out|reach out|check|explore|start|ask your|see a|meet)\b/i;
const GENERIC_ANCHOR = /^(click here|here|read more|learn more|link|this link|this page|website|more|this)$/i;
const AUTH_HOST = /(\.gov(\.[a-z]{2})?|\.edu(\.[a-z]{2})?|\.ac\.[a-z]{2}|\.nic\.in|\.org(\.[a-z]{2})?|who\.int|nih\.gov|wikipedia\.org|nhs\.uk|mayoclinic|clevelandclinic|medlineplus|cdc\.gov|iso\.org|bis\.gov\.in)$/i;

export function sentencesOf(plain: string): string[] { return plain.split(/(?<=[.!?])\s+(?=[A-Z0-9“"'])/).map((s) => s.trim()).filter((s) => wc(s) > 2); }

const NON_INCLUSIVE: [RegExp, string][] = [[/\bmanpower\b/i, 'manpower: use workforce'], [/\bchairman\b/i, 'chairman: use chairperson'], [/\bwhitelist\b/i, 'whitelist: use allowlist'], [/\bblacklist\b/i, 'blacklist: use blocklist'],
  [/\bmankind\b/i, 'mankind: use humankind'], [/\bman-?hours?\b/i, 'man-hours: use work hours'], [/\bhandicapped\b/i, 'handicapped: use person with a disability'], [/\bcrippled?\b/i, 'cripple: use person with a disability'],
  [/\bfireman\b/i, 'fireman: use firefighter'], [/\bpoliceman\b/i, 'policeman: use police officer'], [/\bhousewife\b/i, 'housewife: use homemaker'], [/\bsuffers? from\b/i, 'suffers from: use has / lives with']];
const PROMO_RE = /\b(buy now|limited time|100% guaranteed|act now|order now|promo code|coupon code|discount code|affiliate link|special offer|don'?t miss out|hurry up)\b/i;

// ---- Pure checks (no network) ----
export function prePublishChecks(i: AuditInput): AuditItem[] {
  const out: AuditItem[] = [];
  const P = profileOf(i.type);
  const S = { ...AUDIT_SETTINGS, ...(P.settings || {}) };
  const add = (kpi: string, key: string, group: string, label: string, status: AuditStatus, detail: string) => out.push({ key, group, label, status, detail, kpi });
  const html = i.content || '';
  const plain = text(html);
  const words = wc(plain);
  const kw = norm(i.keyword || '');
  const kwTok = tokens(i.keyword || '');
  const has = (s: string) => !!kw && norm(s).includes(kw);
  const t = (i.title || '').trim();
  const st = (i.seoTitle || i.title || '').trim();
  const md = (i.metaDescription || '').trim();
  const hs = (n: number) => [...html.matchAll(new RegExp(`<h${n}[^>]*>([\\s\\S]*?)</h${n}>`, 'gi'))].map((m) => text(m[1]));
  const h1b = hs(1), h2 = hs(2), h3 = hs(3);
  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]);
  // Sentences are counted from the body text: headings are not sentences, and each paragraph or list item ends a sentence.
  const sentences = sentencesOf(text(html.replace(/<h[1-6]\b[^>]*>[\s\S]*?<\/h[1-6]>/gi, ' ').replace(/([^.!?\s])\s*<\/(li|p)>/gi, '$1.</$2>')));
  const wordsArr = plain.split(/\s+/).filter(Boolean);
  const nPlain = norm(plain);
  const titleSlug = t.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9\s-]/g, '').trim().replace(/[\s-]+/g, '-');
  const slug = (i.slug || '').trim().toLowerCase() || titleSlug;
  const firstP = text((html.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i) || [])[1] || '');
  const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);

  // ---- Title and meta ----
  add('KPI-004', 'title_len', 'Title & meta', `SEO title length (${S.titleMin}-${S.titleMax} characters)`, st.length >= S.titleMin && st.length <= S.titleMax ? 'pass' : 'warn', `${st.length} characters${st.length > S.titleMax ? '; shorten it so it is not cut off in search results' : ''}.`);
  add('KPI-005', 'meta_len', 'Title & meta', `Meta description exists (${S.metaMin}-${S.metaMax} characters)`, md.length >= S.metaMin && md.length <= S.metaMax ? 'pass' : md ? 'warn' : 'fail', md ? `${md.length} characters.` : 'Missing.');
  add('KPI-005', 'meta_cta', 'Title & meta', 'Meta description invites the click (action word)', CTA_RE.test(md) || /\b(learn|discover|read|know|understand|see)\b/i.test(md) ? 'pass' : 'warn', 'Add an action word (learn, discover, find out, book ...).');
  const dup = (i.others || []).find((o) => md && o.metaDescription && norm(o.metaDescription) === norm(md));
  add('KPI-005', 'meta_unique', 'Title & meta', 'Meta description is unique', dup ? 'fail' : 'pass', dup ? `Same description as the blog on ${dup.site.replace(/^https?:\/\//, '')}.` : `Unique among ${P.duplicateOf}.`);
  const tt = tokens(t), stt = tokens(st);
  const align = tt.length ? Math.round((tt.filter((w) => stt.includes(w)).length / tt.length) * 100) : 100;
  add('KPI-011', 'title_h1', 'Title & meta', 'SEO title and H1 name the same subject', align >= 50 ? 'pass' : 'warn', align >= 50 ? 'Same subject.' : `Only ${align}% of the H1 words are in the SEO title.`);
  add('KPI-008', 'kw_set', 'Title & meta', 'One clear primary keyphrase', kw ? 'pass' : 'fail', kw ? `"${i.keyword}".` : 'No target keyword in the sheet.');
  const slugOk = slug.length <= S.slugMax && kwTok.length > 0 && kwTok.every((w) => slug.includes(w));
  add('KPI-006', 'slug', 'URL', `Address is short and has the keyphrase (up to ${S.slugMax} characters)`, slugOk ? 'pass' : 'warn', `/${slug}/ (${slug.length} characters${kwTok.length && !kwTok.every((w) => slug.includes(w)) ? ', keyphrase not fully in it' : ''}). ${i.slug ? 'This is the address from the sheet (Slug column).' : 'The site builds the address from the title: a shorter title gives a shorter address.'}`);
  add('KPI-006', 'slug_chars', 'URL', 'Address is lowercase with hyphens', /^[a-z0-9-]+$/.test(slug) ? 'pass' : 'warn', 'The site writes it in lowercase with hyphens.');
  const ex = (i.excerpt || '').trim();
  add('KPI-037', 'excerpt', 'Title & meta', `Excerpt after the H1 (${S.excerptMin}-${S.excerptMax} characters)`, ex.length >= S.excerptMin && ex.length <= S.excerptMax ? 'pass' : 'warn', ex ? `${ex.length} characters.` : 'No excerpt in the sheet.');

  // ---- Headings ----
  add('KPI-017', 'h1_body', 'Headings', 'One clear H1 (the post title); none inside the body', h1b.length === 0 ? 'pass' : 'fail', h1b.length ? `${h1b.length} H1 tag(s) in the body.` : 'The title is the only H1.');
  const order = [...html.matchAll(/<h([1-6])\b/gi)].map((m) => Number(m[1]));
  let skip = false; for (let k = 1; k < order.length; k++) if (order[k] > order[k - 1] + 1) skip = true;
  const firstH = order[0];
  add('KPI-018', 'h_order', 'Headings', 'H2-H6 hierarchy is logical (no skipped levels)', !skip && (firstH === undefined || firstH === 2) ? 'pass' : 'warn', skip ? 'A heading level is skipped (for example H2 then H4).' : firstH && firstH !== 2 ? 'The first heading should be an H2.' : `${h2.length} H2, ${h3.length} H3.`);
  const parts = html.split(/<h[1-6]\b[^>]*>[\s\S]*?<\/h[1-6]>/i).map((x) => wc(text(x)));
  const longest = Math.max(0, ...parts);
  add('KPI-211', 'sections', 'Headings', `No section longer than ${S.sectionMaxWords} words without a subheading`, longest <= S.sectionMaxWords ? 'pass' : longest <= S.sectionWarnWords ? 'warn' : 'fail', `Longest stretch without a subheading: ${longest} words.`);

  // ---- Keyphrase ----
  const where = [['SEO title', has(st)], ['meta description', has(md)], ['address', !!kwTok.length && kwTok.every((w) => slug.includes(w))], ['first paragraph', has(firstP)], ['a subheading', has([...h2, ...h3].join(' '))]] as [string, boolean][];
  const missing = where.filter((x) => !x[1]).map((x) => x[0]);
  add('KPI-021', 'kw_placement', 'Keyphrase', 'Keyphrase in the SEO title, meta description, address, first paragraph and a subheading', !kw ? 'fail' : missing.length === 0 ? 'pass' : missing.length <= 2 ? 'warn' : 'fail', !kw ? 'No target keyword.' : missing.length ? `Missing in: ${missing.join(', ')}.` : 'Placed everywhere it should be.');
  const kwSent = kw ? sentences.filter((s) => has(s)).length : 0;
  const dens = pct(kwSent, sentences.length);
  add('KPI-022', 'kw_density', 'Keyphrase', `Keyphrase in ${S.densityMin}-${S.densityWarnMax}% of sentences (over ${S.densityFailMax}% fails)`, dens > S.densityFailMax ? 'fail' : dens >= S.densityMin && dens <= S.densityWarnMax ? 'pass' : 'warn', `${dens}% of sentences (${kwSent} of ${sentences.length}).`);
  const freq = new Map<string, number>(); for (const w of nPlain.split(' ')) if (w.length > 3 && !STOP.has(w)) freq.set(w, (freq.get(w) || 0) + 1);
  let topW = '', topN = 0; for (const [w, n] of freq) if (n > topN) { topN = n; topW = w; }
  const stuffed = topN >= S.stuffWordUses && (topN / Math.max(1, words)) * 100 >= S.stuffPct;
  add('KPI-338', 'kw_stuffing', 'Keyphrase', 'No word repeated unnaturally (keyword stuffing)', stuffed ? 'fail' : 'pass', stuffed ? `"${topW}" is used ${topN} times (${Math.round((topN / words) * 1000) / 10}% of the text).` : `Most used word: "${topW}" ${topN}x.`);
  const secs = (i.secondary || '').split(/[,;\n|]+/).map((x) => norm(x)).filter(Boolean);
  const secUsed = secs.filter((x) => nPlain.includes(x));
  const secPct = pct(secUsed.length, secs.length);
  add('KPI-020', 'kw_secondary', 'Keyphrase', `Related / secondary keywords used (${S.semanticMinPct}%+)`, secs.length ? (secPct >= S.semanticMinPct ? 'pass' : 'warn') : 'info', secs.length ? `${secUsed.length} of ${secs.length} used${secUsed.length < secs.length ? '; missing: ' + secs.filter((x) => !secUsed.includes(x)).join(', ') : ''}.` : 'No secondary keywords in the sheet.');
  const topicTok = [...new Set([...tokens(t), ...kwTok])];
  const topicPct = pct(topicTok.filter((w) => nPlain.includes(w)).length, topicTok.length);
  const kwCount = kw ? (nPlain.match(new RegExp(`(?:^| )${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?= |$)`, 'g')) || []).length : 0;
  add('KPI-019', 'entity', 'Keyphrase', `Main topic named ${S.entityMentions}+ times; ${S.titleTermsPct}%+ of the title and keyphrase terms discussed`, kwCount >= S.entityMentions && topicPct >= S.titleTermsPct ? 'pass' : 'warn', `"${i.keyword || ''}" appears ${kwCount}x; ${topicPct}% of the topic terms are in the text.`);

  // ---- Content ----
  const target = i.wordTarget || 0;
  add('KPI-023', 'depth', 'Content', `Enough depth (${S.minWords}+ words, FAQ included; ${S.deepWords}+ for in-depth topics)`, words < S.minWords ? 'fail' : (target >= S.deepWords && words < S.deepWords) || (target && words < target * S.plannedShare) ? 'warn' : 'pass', `${words} words${target ? ` (planned ${target})` : ''}.`);
  const paras = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => wc(text(m[1]))).filter((n) => n > 0);
  const longP = paras.filter((n) => n > S.paraMax).length;
  add('KPI-039', 'paragraphs', 'Content', `No paragraph over ${S.paraMax} words`, longP === 0 ? 'pass' : 'warn', `${paras.length} paragraphs${longP ? `, ${longP} over ${S.paraMax} words` : ''}.`);
  const longPct = pct(sentences.filter((s) => wc(s) > S.longSentenceWords).length, sentences.length);
  add('KPI-040', 'sentence_len', 'Content', `Sentence length (up to ${S.longSentenceMaxPct}% of sentences over ${S.longSentenceWords} words)`, longPct <= S.longSentenceMaxPct ? 'pass' : longPct <= S.longSentenceWarnPct ? 'warn' : 'fail', `${longPct}% of sentences are over ${S.longSentenceWords} words.`);
  const syl = wordsArr.reduce((a, w) => a + syllables(w), 0);
  const avgSent = sentences.length ? words / sentences.length : words;
  const ease = words && sentences.length ? Math.round(206.835 - 1.015 * avgSent - 84.6 * (syl / words)) : 0;
  add('KPI-212', 'readability', 'Content', `Flesch reading ease (${S.fleschGood}+ good, ${S.fleschOk}-${S.fleschGood - 1} acceptable)`, ease >= S.fleschGood ? 'pass' : ease >= S.fleschOk ? 'warn' : 'fail', `Flesch reading ease ${ease}.`);
  const complex = pct(wordsArr.filter((w) => syllables(w) >= 3).length, words);
  add('KPI-208', 'word_complexity', 'Content', `Word complexity (up to ${S.complexMaxPct}% of words with 3+ syllables)`, complex <= S.complexMaxPct ? 'pass' : complex <= S.complexWarnPct ? 'warn' : 'fail', `${complex}% of words have 3+ syllables.`);
  const trans = pct(sentences.filter((s) => TRANS_RE.test(s)).length, sentences.length);
  add('KPI-042', 'transitions', 'Content', `Transition words (${S.transitionMinPct}%+ of sentences)`, trans >= S.transitionMinPct ? 'pass' : trans >= S.transitionWarnPct ? 'warn' : 'fail', `Transition words in ${trans}% of sentences (estimate).`);
  const passive = pct(sentences.filter((s) => PASSIVE_RE.test(s)).length, sentences.length);
  add('KPI-209', 'passive', 'Content', `Passive voice (up to ${S.passiveMaxPct}% of sentences)`, passive <= S.passiveMaxPct ? 'pass' : passive <= S.passiveWarnPct ? 'warn' : 'fail', `Passive voice in about ${passive}% of sentences (estimate).`);
  let run = 1, worst = 1, runWord = '';
  for (let k = 1; k < sentences.length; k++) {
    const a = norm(sentences[k - 1]).split(' ')[0], b = norm(sentences[k]).split(' ')[0];
    run = a && a === b ? run + 1 : 1; if (run > worst) { worst = run; runWord = b; }
  }
  add('KPI-210', 'consecutive', 'Content', `No ${S.sameStartMax} sentences in a row start with the same word`, worst < S.sameStartMax ? 'pass' : 'warn', worst >= S.sameStartMax ? `${worst} sentences in a row start with "${runWord}".` : 'Good variety.');
  const nImgAll = imgs.length + (i.imageUrl ? 1 : 0);
  const per = nImgAll ? Math.round(words / nImgAll) : words;
  // Each guest blog carries ONE image (its featured image): that is the rule for these blogs, so one image per blog passes whatever the length.
  add('KPI-213', 'img_ratio', 'Images', 'One image per blog (the featured image)', nImgAll >= 1 ? 'pass' : 'warn', nImgAll >= 1 ? `${nImgAll} image(s) in the blog.` : `No image: add the featured image (${per} words without one).`);
  const bad = NON_INCLUSIVE.filter(([re]) => re.test(plain));
  add('KPI-043', 'inclusive', 'Content', 'Inclusive language (no non-inclusive terms)', bad.length ? 'warn' : 'pass', bad.length ? bad.map(([, s]) => s).join('; ') : 'None found.');
  const promo = plain.match(PROMO_RE);
  add('KPI-337', 'promo', 'Content', 'No hard-sell or promotional wording', promo ? 'fail' : 'pass', promo ? `Found "${promo[0]}": keep an editorial tone.` : 'Editorial tone.');
  const ftok = tokens(firstP), half = Math.ceil(kwTok.length / 2);
  add('KPI-032', 'answer_first', 'Content', 'Answer-first opening (short first paragraph on the topic)', wc(firstP) > 0 && wc(firstP) <= S.answerFirstWords && (!kwTok.length || kwTok.filter((w) => ftok.includes(w)).length >= half) ? 'pass' : 'warn', `First paragraph: ${wc(firstP)} words${has(firstP) ? ', has the keyphrase' : ''}.`);
  const tail = norm(plain.split(/Frequently Asked Questions/i)[0].split(/\s+/).slice(-S.ctaTailWords).join(' '));
  add('KPI-046', 'cta', 'Content', 'Call to action near the end', CTA_RE.test(tail) ? 'pass' : 'warn', 'Close with a clear next step (book, call, visit, contact ...).');
  const nums = (plain.match(/\b\d[\d,.]*\s?(%|percent|years?|months?|days?|cm|mm|kg|mg|ml|lakh|crore|rs|₹)?/gi) || []).length;
  add('KPI-174', 'evidence', 'Content', 'Concrete facts, figures or examples included', nums >= 3 || /\b(for example|for instance|such as|case)\b/i.test(plain) ? 'pass' : 'warn', `${nums} figures found.`);

  // ---- Search intent (estimate) ----
  const kt = norm(`${i.keyword || ''} ${i.title || ''}`);
  const commercial = /\b(best|top|cost|price|near me|hospital|doctor|clinic|surgeon|specialist|services?|buy|compare|vs|review)\b/.test(kt);
  const howto = h2.some((h) => /^(how|steps?|step \d)/i.test(h)) || /\bhow to\b/i.test(i.title || '');
  const info = /\b(what|why|symptoms?|causes?|guide|tips|meaning|types|signs)\b/.test(kt);
  const intentWant = commercial ? 'commercial' : info ? 'informational' : 'informational';
  const bodyIntent = howto && !commercial ? 'how-to' : /\b(choose|compare|cost|price|book|appointment|best)\b/i.test(plain) ? 'commercial' : 'informational';
  add('KPI-009', 'intent', 'Search intent', 'Article format matches the search intent (estimate)', intentWant === 'commercial' && bodyIntent === 'how-to' ? 'warn' : 'pass', `Keyphrase/title suggest ${intentWant}; the article reads as ${bodyIntent}.`);

  // ---- Links ----
  const anchors = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].map((m) => ({ attrs: m[1], href: (m[1].match(/href\s*=\s*["']([^"']*)["']/i) || [])[1] || '', anchor: text(m[2]) }));
  const links = anchors.filter((l) => /^https?:\/\//i.test(l.href));
  const th = host(i.targetHost || i.targetUrl || '');
  const tl = th ? links.filter((l) => host(l.href) === th || host(l.href).endsWith('.' + th)) : [];
  const ext = links.filter((l) => !tl.includes(l));
  if (P.strictLinks) {
    add('KPI-339', 'link_target', 'Links', `One link to the customer's page (max ${S.targetLinks} inbound)`, tl.length === S.targetLinks ? 'pass' : 'fail', `${tl.length} link(s).`);
    add('KPI-339', 'link_external', 'Links', `${S.externalLinks} to ${S.externalLinksMax} external editorial sources (max ${S.externalLinksMax} outbound)`, ext.length >= S.externalLinks && ext.length <= S.externalLinksMax ? 'pass' : 'fail', `${ext.length} external link(s).`);
    const declared = i.targetUrl ? links.some((l) => host(l.href) === host(i.targetUrl as string) && l.href.replace(/\/+$/, '') === (i.targetUrl as string).replace(/\/+$/, '')) : true;
    add('KPI-339', 'link_declared', 'Links', 'The business link is the one declared in the sheet', i.targetUrl ? (declared ? 'pass' : 'fail') : 'info', i.targetUrl ? (declared ? i.targetUrl : `The text does not link to ${i.targetUrl}.`) : 'No target page in the sheet.');
  } else {
    add('KPI-048', 'link_target', 'Links', `${S.internalLinksMin}+ relevant internal links in the body`, tl.length >= S.internalLinksMin ? 'pass' : 'warn', `${tl.length} internal link(s).`);
    add('KPI-056', 'link_external', 'Links', 'At least 1 outbound link to a trustworthy source', ext.length >= 1 ? 'pass' : 'warn', `${ext.length} external link(s).`);
  }
  const generic = links.filter((l) => GENERIC_ANCHOR.test(l.anchor) || wc(l.anchor) > 8 || !l.anchor);
  const byAnchor = new Map<string, Set<string>>(); for (const l of links) { const k = norm(l.anchor); if (!byAnchor.has(k)) byAnchor.set(k, new Set()); byAnchor.get(k)!.add(l.href.replace(/\/+$/, '')); }
  const reused = [...byAnchor].filter(([, v]) => v.size > 1).map(([k]) => k);
  add('KPI-050', 'anchor', 'Links', 'Descriptive anchors; one anchor text per destination', generic.length || reused.length ? 'warn' : 'pass', generic.length ? `Anchor not descriptive: "${generic[0].anchor || '(empty)'}".` : reused.length ? `The anchor "${reused[0]}" points to different pages.` : links.map((l) => `"${l.anchor}"`).join(', ') || 'No links.');
  const noHref = anchors.filter((l) => !l.href || /^(javascript:|#$)/i.test(l.href)).length;
  add('KPI-049', 'crawlable', 'Links', 'Links are real anchors with valid addresses', noHref ? 'warn' : 'pass', noHref ? `${noHref} link(s) without a valid address.` : 'All links use valid addresses.');
  const inHeading = [...html.matchAll(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi)].filter((m) => /<a\b/i.test(m[1]));
  add('KPI-052', 'contextual', 'Links', 'Links sit inside the text (not in headings)', inHeading.length === 0 ? 'pass' : 'warn', inHeading.length ? 'A link is inside a heading.' : 'Yes.');
  const nf = anchors.filter((l) => /\brel\s*=\s*["'][^"']*(nofollow|sponsored|ugc)/i.test(l.attrs)).length;
  add('KPI-206', 'rel_policy', 'Links', 'Editorial links are not nofollowed by accident', nf && !i.nofollow ? 'warn' : 'pass', nf ? (i.nofollow ? `${nf} link(s) with rel, as declared in the sheet.` : `${nf} link(s) with rel nofollow/sponsored that the sheet does not declare.`) : 'No rel restrictions.');
  const eh = ext[0] ? host(ext[0].href) : '';
  add('KPI-027', 'authority', 'Links', 'The outside source is authoritative (government, institution, recognised body)', !ext.length ? 'warn' : AUTH_HOST.test(eh) ? 'pass' : 'info', ext.length ? `${eh}${AUTH_HOST.test(eh) ? ' (authoritative)' : ': check that it is a trusted source'}.` : 'No external reference.');
  const sn = (i.sourceName || '').trim();
  add('KPI-157', 'source_named', 'Trust (E-E-A-T)', 'Source named in the text', sn ? (norm(plain).includes(norm(sn).slice(0, 30)) ? 'pass' : 'warn') : 'info', sn ? `"${sn}".` : 'No source name in the sheet.');

  // ---- Images ----
  const alt = (i.imageAlt || '').trim();
  add('KPI-335', 'img_featured', 'Images', 'Featured image present', i.imageUrl ? 'pass' : 'fail', i.imageUrl ? 'Yes.' : 'Put a picture in the Word file.');
  const inAlt = imgs.length - imgs.filter((x) => !/\balt\s*=\s*["'][^"']+["']/i.test(x)).length;
  add('KPI-063', 'img_alt', 'Images', 'Featured and body images have meaningful alt text', alt && alt.length >= S.altMin && alt.length <= S.altMax && norm(alt) !== kw && inAlt === imgs.length ? 'pass' : (!alt || alt.length < S.altMin ? 'fail' : 'warn'), (alt ? `Featured: "${alt}" (${alt.length} characters).` : 'Featured image has no alt text.') + (imgs.length ? ` Body: ${inAlt}/${imgs.length} with alt.` : ''));
  const file = (i.imageUrl || '').split('?')[0].split('/').pop() || '';
  const fileTok = norm(file.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]/g, ' '));
  add('KPI-062', 'img_file', 'Images', 'Image file name is descriptive', i.imageUrl ? (kwTok.some((w) => fileTok.includes(w)) ? 'pass' : 'warn') : 'info', i.imageUrl ? `${file} ${kwTok.some((w) => fileTok.includes(w)) ? '' : '(no keyword word in the name; fixed on the next upload of the Word file)'}`.trim() : '-');

  // ---- FAQ and AI answers ----
  const faq = (i.faq || []).filter((f) => f.q && f.a);
  const okFaq = faq.filter((f) => /\?\s*$/.test(f.q.trim()) && wc(f.a) >= S.faqAnswerMin && wc(f.a) <= S.faqAnswerMax).length;
  const uniq = new Set(faq.map((f) => norm(f.q))).size === faq.length;
  add('KPI-036', 'faq', 'FAQ & AI', `${S.faqMin}+ visible FAQs, each a question with a ${S.faqAnswerMin}-${S.faqAnswerMax} word answer`, faq.length >= S.faqMin && okFaq === faq.length && uniq ? 'pass' : 'warn', `${faq.length} FAQ(s); ${okFaq} phrased as a question with a ${S.faqAnswerMin}-${S.faqAnswerMax} word answer${uniq ? '' : '; some questions repeat'}.`);
  add('KPI-163', 'faq_block', 'FAQ & AI', 'FAQ block is visible in the article', /frequently asked/i.test(html) ? 'pass' : 'warn', /frequently asked/i.test(html) ? 'Yes.' : 'No FAQ heading found.');
  const aeo = wc(i.aeo || '');
  add('KPI-033', 'aeo', 'FAQ & AI', `Short direct answer to quote (AI answer summary, ${S.aeoMin}-${S.aeoMax} words)`, aeo >= S.aeoMin && aeo <= S.aeoMax ? 'pass' : aeo ? 'warn' : 'fail', aeo ? `${aeo} words.` : 'Missing (AEO column in the sheet).');
  const qHeads = [...h2, ...h3].filter((h) => /\?\s*$/.test(h) || /^(what|why|how|when|which|who|can|is|are|does|do|should)\b/i.test(h)).length;
  add('KPI-152', 'q_headings', 'FAQ & AI', 'Question-style headings where they match real questions', qHeads ? 'pass' : 'warn', `${qHeads} question heading(s).`);
  const struct = /<(ul|ol|table)\b/i.test(html);
  add('KPI-155', 'structure', 'FAQ & AI', 'Lists, steps or tables make answers easy to extract', struct ? 'pass' : 'warn', struct ? `Has ${[/<ul\b/i.test(html) && 'a list', /<ol\b/i.test(html) && 'numbered steps', /<table\b/i.test(html) && 'a table'].filter(Boolean).join(', ')}.` : 'No list, steps or table in the text.');

  // ---- Uniqueness (against the other posts of this customer) ----
  const shingles = (s: string) => { const w = norm(text(s)).split(' '); const set = new Set<string>(); for (let k = 0; k + 6 <= w.length; k += 2) set.add(w.slice(k, k + 6).join(' ')); return set; };
  const mine = shingles(html); let best = 0, bestSite = '';
  for (const o of i.others || []) {
    if (!o.content) continue; const other = shingles(o.content); if (!mine.size || !other.size) continue;
    let same = 0; for (const x of mine) if (other.has(x)) same++;
    const p = Math.round((same / Math.min(mine.size, other.size)) * 100); if (p > best) { best = p; bestSite = o.site; }
  }
  add('KPI-024', 'duplicate', 'Uniqueness', `Not a duplicate of ${P.duplicateOf} (under ${S.dupWarnPct}% shared phrasing)`, best >= S.dupFailPct ? 'fail' : best >= S.dupWarnPct ? 'warn' : 'pass', best ? `Closest match shares ${best}% of its phrasing (${bestSite.replace(/^https?:\/\//, '')}).` : 'No overlap found.');
  // Guest posts and backlinks of one customer share the seed keyphrase on purpose: there the blog's own secondary keyword is what must be unique.
  const sec1 = norm((i.secondary || '').split(/[,;\n|]+/)[0] || '');
  const same = P.sharedSeed
    ? (sec1 ? (i.others || []).find((o) => o.secondary && norm(o.secondary.split(/[,;\n|]+/)[0] || '') === sec1) : undefined)
    : (kw ? (i.others || []).find((o) => o.keyword && norm(o.keyword) === kw) : undefined);
  const what = P.sharedSeed ? 'secondary keyphrase' : 'primary keyphrase';
  add('KPI-045', 'cannibal', 'Uniqueness', `No other article targets the same ${what}`, same ? 'warn' : 'pass', same ? `The blog on ${same.site.replace(/^https?:\/\//, '')} uses the same ${what}.` : `Unique ${what}.`);
  add('KPI-024', 'original', 'Uniqueness', 'Originality against the web', 'info', 'Not measurable here. The site compares it with its own articles after publishing.');
  return out.filter((x) => !P.skip.includes(x.key));
}

// ---- Network checks: links alive, redirects, image format / size / dimensions ----
export function imageDims(b: Buffer): { format: string; w: number; h: number } | null {
  try {
    if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { format: 'png', w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
    if (b.length > 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
      const k = b.toString('ascii', 12, 16);
      if (k === 'VP8X') return { format: 'webp', w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
      if (k === 'VP8L') { const v = b.readUInt32LE(21); return { format: 'webp', w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 }; }
      if (k === 'VP8 ') return { format: 'webp', w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    }
    if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
      let p = 2;
      while (p + 9 < b.length) {
        if (b[p] !== 0xff) { p++; continue; }
        const m = b[p + 1];
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { format: 'jpeg', h: b.readUInt16BE(p + 5), w: b.readUInt16BE(p + 7) };
        p += 2 + b.readUInt16BE(p + 2);
      }
    }
  } catch { /* unreadable */ }
  return null;
}

export async function linkAndImageChecks(i: AuditInput): Promise<AuditItem[]> {
  const out: AuditItem[] = [];
  const S = AUDIT_SETTINGS;
  const urls = new Set<string>();
  for (const m of (i.content || '').matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["']/gi)) if (/^https?:\/\//i.test(m[1])) urls.add(m[1]);
  for (const u of [i.targetUrl, i.outboundUrl]) if (u && /^https?:\/\//i.test(u)) urls.add(u);
  const list = [...urls].slice(0, S.linksToTest);
  const res = await pool(list, 4, async (u) => {
    let r = await fetchPage(u, { timeout: 10000, method: 'HEAD' }).catch(() => null);
    if (!r || r.status === 405 || r.status === 403 || r.status === 501) r = await fetchPage(u, { timeout: 12000, method: 'GET' }).catch(() => null);
    return { u, status: r?.status ?? 0, hops: r?.hops?.length ?? 0 };
  });
  const broken = res.filter((r) => r.status >= 400);
  const silent = res.filter((r) => r.status === 0);
  out.push({ key: 'links_alive', group: 'Links', kpi: 'KPI-058', label: 'Broken links (every link answers)', status: broken.length ? 'fail' : silent.length ? 'warn' : 'pass',
    detail: broken.length ? broken.map((b) => `${b.u} (${b.status})`).join('; ') + (silent.length ? `; no answer: ${silent.map((b) => b.u).join('; ')}` : '')
      : silent.length ? `No answer (slow or blocking checks, try again): ${silent.map((b) => b.u).join('; ')}` : `${res.length} link(s) checked, all answer.` });
  const chains = res.filter((r) => r.hops > 1);
  out.push({ key: 'links_redirect', group: 'Links', kpi: 'KPI-059', label: 'No redirect chains in the links', status: chains.length ? 'warn' : 'pass', detail: chains.length ? `Link to the final address: ${chains.map((c) => c.u).join('; ')}` : 'No chains.' });
  if (i.imageUrl && /^https?:\/\//i.test(i.imageUrl)) {
    let buf: Buffer | null = null, bytes = 0;
    try {
      const u = new URL(i.imageUrl);
      if (await isPublicHost(u.hostname)) {
        const r = await fetch(i.imageUrl, { signal: AbortSignal.timeout(12000) });
        if (r.ok) { const ab = Buffer.from(await r.arrayBuffer()); bytes = ab.length; buf = ab.subarray(0, 4096); }
      }
    } catch { /* unknown */ }
    const kb = bytes ? Math.round(bytes / 1024) : null;
    const d = buf ? imageDims(buf) : null;
    out.push({ key: 'img_size', group: 'Images', kpi: 'KPI-065', label: `Image is compressed (${S.imageMaxKb} KB or less)`, status: kb === null ? 'info' : kb <= S.imageMaxKb ? 'pass' : 'warn', detail: kb === null ? 'Size could not be read.' : `${kb} KB.` });
    out.push({ key: 'img_format', group: 'Images', kpi: 'KPI-065', label: 'Image format is WebP', status: !d ? 'info' : d.format === 'webp' ? 'pass' : 'warn', detail: d ? (d.format === 'webp' ? 'WebP.' : `${d.format.toUpperCase()}: WebP is smaller and is the target format.`) : 'Format could not be read.' });
    out.push({ key: 'img_dims', group: 'Images', kpi: 'KPI-065', label: `Image fits within ${S.imageMaxW} x ${S.imageMaxH}`, status: !d ? 'info' : d.w <= S.imageMaxW && d.h <= S.imageMaxH ? 'pass' : 'warn', detail: d ? `${d.w} x ${d.h}.` : 'Size could not be read.' });
  }
  return out;
}

// What the audit covers, against the 346-item checklist. The rest is checked by the network site once the article is live.
export function summarize(items: AuditItem[]): AuditResult {
  const counts = { pass: 0, warn: 0, fail: 0, info: 0 };
  for (const x of items) counts[x.status]++;
  const scored = counts.pass + counts.warn + counts.fail;
  const score = scored ? Math.round(((counts.pass + counts.warn * 0.5) / scored) * 100) : 0;
  const done = new Set(items.flatMap((x) => (x.kpi || '').split(',').map((k) => k.trim()).filter(Boolean)));
  const left = CHECKLIST.filter((r) => !done.has(r[0]));
  const site = left.filter((r) => r[6] === 'site');
  const byCat = new Map<string, number>(); for (const r of site) byCat.set(r[2], (byCat.get(r[2]) || 0) + 1);
  const afterPublish = [...byCat].sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c} (${n})`);
  return { at: new Date().toISOString(), score, counts, items, afterPublish, afterPublishTotal: site.length, manualTotal: left.length - site.length, checklistTotal: CHECKLIST.length, covered: CHECKLIST.length - left.length };
}
