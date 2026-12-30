// ONE place for the pre-publish SEO audit rules, shared by every article type.
// The numbers are the "Openink audit target" values of the final checklist (audit-checklist.ts, 346 items) and match the sites' own audit.
// A new Layer / article type: add it to ArticleType + AUDIT_PROFILES (and pass `type` to the audit), never copy the checks.
export type ArticleType = 'guest_post' | 'backlink_1000' | 'website_blog' | 'seo_blog' | 'article';

export const AUDIT_SETTINGS = {
  // metadata (KPI-004/005/006/037)
  titleMin: 30, titleMax: 60, metaMin: 120, metaMax: 160, slugMax: 75, excerptMin: 50, excerptMax: 300,
  // headings and sections (KPI-211)
  sectionMaxWords: 300, sectionWarnWords: 400,
  // keyword (KPI-019/020/021/022/338)
  densityMin: 0.5, densityWarnMax: 3, densityFailMax: 4, stuffWordUses: 12, stuffPct: 4.5, semanticMinPct: 60, entityMentions: 2, titleTermsPct: 80,
  // content (KPI-023/039/040/042/208/209/210/212/213)
  minWords: 800, deepWords: 1200, plannedShare: 0.8, paraMax: 150,
  longSentenceWords: 20, longSentenceMaxPct: 25, longSentenceWarnPct: 35, fleschGood: 60, fleschOk: 40,
  complexMaxPct: 15, complexWarnPct: 20, passiveMaxPct: 10, passiveWarnPct: 15, transitionMinPct: 30, transitionWarnPct: 20, sameStartMax: 3, ctaTailWords: 140, answerFirstWords: 80,
  // images (KPI-063/065/213/335)
  imageWordsPer: 400, imageMaxKb: 100, imageMaxW: 1468, imageMaxH: 768, altMin: 10, altMax: 125,
  // FAQ and AI answers (KPI-036/151)
  faqMin: 3, faqAnswerMin: 15, faqAnswerMax: 120, aeoMin: 30, aeoMax: 80,
  // uniqueness (KPI-024/045)
  dupWarnPct: 30, dupFailPct: 50,
  // links (KPI-048/339/058)
  targetLinks: 1, externalLinks: 1, externalLinksMax: 2, internalLinksMin: 2, linksToTest: 15,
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
  /** true: the posts of one customer share the seed keyphrase on purpose (guest posts / backlinks), so the cannibalization check compares the secondary keyword. */
  sharedSeed?: boolean;
}

export const AUDIT_PROFILES: Record<ArticleType, AuditProfile> = {
  guest_post: { label: 'Guest post', skip: [], duplicateOf: "this customer's other guest posts", strictLinks: true, sharedSeed: true },
  backlink_1000: { label: 'Backlinks 1000', skip: [], duplicateOf: "this customer's other backlink posts", strictLinks: true, sharedSeed: true },
  website_blog: { label: 'Website blog', skip: [], duplicateOf: "this customer's other blogs", strictLinks: false },
  seo_blog: { label: 'SEO blog', skip: [], duplicateOf: 'the other SEO blogs', strictLinks: false },
  article: { label: 'Article', skip: [], duplicateOf: 'the other articles', strictLinks: false },
};

export const profileOf = (type?: string | null): AuditProfile => AUDIT_PROFILES[(type as ArticleType) || 'guest_post'] || AUDIT_PROFILES.guest_post;
