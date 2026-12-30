// Email Marketing: SEO / AEO / GEO / AIO score cards and the E-E-A-T score of one link, worked out from the checks of its stored SEO audit.
// A check that is not listed as failed or warning in the audit counts as passed (the audit stores only the checks that need attention).
// Failed = 0, warning = half a point, passed = one point; a card is the share of its checks, 0-100. Fewer than three checks in a card = no score (null).

export interface Card { score: number | null; checks: number; issues: string[] }
export interface ScoreCards {
  seo: Card; aeo: Card; geo: Card; aio: Card; eeat: Card;
  eeatParts: { experience: number | null; expertise: number | null; authority: number | null; trust: number | null };
}

// Checks the audit of a Business Profile runs (14 checks); every other link runs the 70-check article audit.
const BP_KEYS = new Set(['links', 'indexnow', 'sitemap', 'live', 'meta_description', 'canonical', 'schema_org', 'schema_breadcrumb', 'og_image', 'answer', 'website_link']);
const ART_KEYS = new Set(['page_name', 'seo_title', 'slug', 'meta_description', 'canonical', 'hero_image', 'google_indexing', 'sitemap', 'seo_score', 'readability_score', 'internal_links', 'submit_llm', 'serp',
  'word_complexity', 'transition_words', 'passive_voice', 'consecutive', 'inclusive', 'subheadings', 'paragraph_length', 'sentence_length', 'word_count', 'text_image', 'broken_links', 'robots_txt',
  'crawl_depth', 'keyword_density', 'semantic', 'search_intent', 'topical', 'uniqueness', 'cannibalization', 'entity', 'anchor_text', 'article_schema', 'faq', 'llms_txt', 'indexnow']);
// Counted as passed unless they FAIL: the audit always flags these three as "to do" although the Engine knows the link is indexed and queued.
const INFO_KEYS = new Set(['google_indexing', 'submit_llm', 'indexnow']);

const SEO = ['seo_title', 'meta_description', 'slug', 'canonical', 'serp', 'keyword_density', 'internal_links', 'anchor_text', 'broken_links', 'links', 'sitemap', 'robots_txt', 'crawl_depth', 'cannibalization', 'word_count', 'hero_image', 'page_name', 'seo_score', 'live'];
const AEO = ['faq', 'answer', 'search_intent', 'subheadings', 'paragraph_length', 'sentence_length', 'readability_score', 'transition_words', 'word_complexity', 'passive_voice', 'consecutive'];
const GEO = ['entity', 'semantic', 'topical', 'uniqueness', 'article_schema', 'schema_org', 'schema_breadcrumb', 'og_image', 'website_link'];
const AIO = ['submit_llm', 'indexnow', 'llms_txt', 'google_indexing', 'robots_txt', 'sitemap', 'article_schema', 'faq', 'answer'];
const EXPERIENCE = ['hero_image', 'text_image', 'og_image'];
const EXPERTISE = ['word_count', 'uniqueness', 'topical', 'semantic', 'entity'];
const AUTHORITY = ['author_verified', 'business_link', 'schema_org', 'article_schema', 'website_link'];
const TRUST = ['links', 'broken_links', 'canonical', 'live', 'inclusive'];

export interface ScoreInput {
  kind: string;
  failed: { key?: string; label?: string; status?: string }[];
  authorVerified: boolean | null;   // null = the audit has no author
  businessLinkFound: boolean | null; // null = not applicable
}

export function scoreCards(inp: ScoreInput): ScoreCards {
  const bp = inp.kind === 'business_profile';
  const universe = bp ? BP_KEYS : ART_KEYS;
  const flagged = new Map<string, { status: string; label: string }>();
  for (const f of inp.failed) if (f && f.key) flagged.set(String(f.key), { status: String(f.status || ''), label: String(f.label || f.key) });
  const credit = (key: string): { c: number; issue: string } | null => {
    if (key === 'author_verified') return inp.authorVerified === null ? null : { c: inp.authorVerified ? 1 : 0, issue: inp.authorVerified ? '' : 'Author not verified' };
    if (key === 'business_link') return bp || inp.businessLinkFound === null ? null : { c: inp.businessLinkFound ? 1 : 0, issue: inp.businessLinkFound ? '' : 'No link to the business page' };
    if (!universe.has(key)) return null;
    const f = flagged.get(key);
    if (!f) return { c: 1, issue: '' };
    if (INFO_KEYS.has(key)) return f.status === 'fail' ? { c: 0, issue: f.label } : { c: 1, issue: '' };
    return f.status === 'fail' ? { c: 0, issue: f.label } : { c: 0.5, issue: f.label };
  };
  const card = (keys: string[]): Card => {
    let sum = 0, n = 0; const issues: string[] = [];
    for (const k of keys) { const r = credit(k); if (!r) continue; sum += r.c; n++; if (r.issue) issues.push(r.issue); }
    return { score: n >= 3 ? Math.round((sum / n) * 100) : null, checks: n, issues };
  };
  const part = (keys: string[]): number | null => card(keys).score ?? (() => {
    // E-E-A-T parts may have only two checks: still show the share when at least two exist.
    let sum = 0, n = 0; for (const k of keys) { const r = credit(k); if (r) { sum += r.c; n++; } }
    return n >= 2 ? Math.round((sum / n) * 100) : null;
  })();
  const eeatKeys = Array.from(new Set([...EXPERIENCE, ...EXPERTISE, ...AUTHORITY, ...TRUST]));
  return {
    seo: card(SEO), aeo: card(AEO), geo: card(GEO), aio: card(AIO), eeat: card(eeatKeys),
    eeatParts: { experience: part(EXPERIENCE), expertise: part(EXPERTISE), authority: part(AUTHORITY), trust: part(TRUST) },
  };
}

export const CARD_HELP = {
  seo: 'Search basics: title, meta description, slug, canonical, links, sitemap, indexing rules',
  aeo: 'Answer engines: FAQ, direct answer, intent match, readable short sentences and paragraphs',
  geo: 'Generative engines: entities, topic coverage, uniqueness, schema and share image',
  aio: 'AI discovery: AI Overviews and LLM access - llms.txt, IndexNow, indexing, sitemap, schema, FAQ',
  eeat: 'Experience, Expertise, Authoritativeness, Trust: visuals, depth and originality, verified author and schema, working links',
};
