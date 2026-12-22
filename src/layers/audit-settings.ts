// ONE place for the pre-publish SEO audit rules, shared by every article type.
// The numbers come from the live site audit (the sites' own checks) and the Website_Architecture checklist.
// A new Layer / article type: add it to ArticleType + AUDIT_PROFILES (and pass `type` to the audit), never copy the checks.
export type ArticleType = 'guest_post' | 'backlink_1000' | 'website_blog' | 'seo_blog' | 'article';

export const AUDIT_SETTINGS = {
  titleMin: 30, titleMax: 60, pageNameMax: 70, metaMin: 120, metaMax: 160,
  h2PerWords: 300, kwIntroWords: 100, densityMin: 0.5, densityMax: 2.5,
  minWords: 600, plannedShare: 0.8, paraMax: 120,
  longSentenceWords: 20, longSentenceMaxPct: 25, fleschMin: 60, complexMaxPct: 15, transitionMinPct: 30, passiveMaxPct: 10, sameStartMax: 3, ctaTailWords: 140,
  imageWordsPer: 400, imageMaxKb: 100, altMin: 10, altMax: 125,
  faqCount: 5, faqAnswerMin: 15, faqAnswerMax: 120, aeoMin: 30, aeoMax: 80,
  slugMax: 60, dupWarnPct: 30, dupFailPct: 50, linksToTest: 15,
  targetLinks: 1, externalLinks: 1,
};
export type AuditSettings = typeof AUDIT_SETTINGS;

export interface AuditProfile {
  label: string;
  /** Check keys that do not apply to this type (their results are left out). */
  skip: string[];
  /** Settings that differ from AUDIT_SETTINGS for this type. */
  settings?: Partial<AuditSettings>;
  /** Wording of the "other posts" in duplicate checks. */
  duplicateOf: string;
  /** true: exactly targetLinks links to the customer's page and externalLinks outside references (guest posts / backlinks). false: the blog's own site, links are free (internal links + at least one external). */
  strictLinks: boolean;
}

const OWN_SITE_SKIP = ['source_named'];
export const AUDIT_PROFILES: Record<ArticleType, AuditProfile> = {
  guest_post: { label: 'Guest post', skip: [], duplicateOf: "this customer's other guest posts", strictLinks: true },
  backlink_1000: { label: 'Backlinks 1000', skip: [], duplicateOf: "this customer's other backlink posts", strictLinks: true },
  website_blog: { label: 'Website blog', skip: OWN_SITE_SKIP, duplicateOf: "this customer's other blogs", strictLinks: false },
  seo_blog: { label: 'SEO blog', skip: OWN_SITE_SKIP, duplicateOf: 'the other SEO blogs', strictLinks: false },
  article: { label: 'Article', skip: OWN_SITE_SKIP, duplicateOf: 'the other articles', strictLinks: false },
};

export const profileOf = (type?: string | null): AuditProfile => AUDIT_PROFILES[(type as ArticleType) || 'guest_post'] || AUDIT_PROFILES.guest_post;
