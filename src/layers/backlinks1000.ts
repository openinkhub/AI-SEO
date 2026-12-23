// Backlinks 1000 (Layers 35-59): PURE plan rules (no Nest / DB imports, unit-testable).
//
// One customer gives 6 seed keywords + 6 website pages (keyword k belongs to page k; all different). Each pair is one "line". Every line runs through 4 tiers.
// The Layer table is the Admin's (Bulk_DA_PA_20_sites.xlsx, 2026-12-23): one blog per site per day, so a network site is never asked for two blogs in a day.
//
//   Layer 35       Tier 1  15 sites x 6 lines = 90 blogs   1200 words  day 6      published by the team on the public platforms (not through the network API)
//   Layers 36-41   Tier 2  20 sites, one line a Layer = 20 blogs a Layer   1000 words  anchor = Primary keyword,     links to a Tier 1 blog of the same line
//   Layers 42-47   Tier 3  30 sites, one line a Layer = 30 blogs a Layer    800 words  anchor = Sub-primary keyword, links to a Tier 2 blog of the same line
//   Layers 48-53   Tier 4  first 50 sites ("app"), one line a Layer = 50 blogs a Layer  600 words  anchor = Secondary keyword, links to a Tier 3 blog of the same line
//   Layers 54-59   Tier 4  last 50 sites ("site"), one line a Layer = 50 blogs a Layer  600 words
//   Day 5          10 master blogs on the customer's own website (1000 words). They are kept in the row of Layer 59 (Layers stop at 59) but are published on Day 5.
//
// A blog links to the upper-tier blog of the SAME line, spread evenly (site s -> upper site s mod upperSites), so every upper blog gets at least one inbound link
// and none gets more than one extra. Month cycle: Day 1 profile setup, Day 2 Topical Authority, Day 3-5 cluster check and updates (Day 5 also publishes the 10 master blogs), Day 6-30 publishing (Layer n on Day n - 29).

export const B1000_LINES = 6;
export const B1000_FIRST_LAYER = 35;
export const B1000_LAST_LAYER = 59;
export const B1000_MASTER_LAYER = 59; // the Layer row that holds them
export const B1000_MASTER_DAY = 5; // the day they are published
export const B1000_MASTER_BLOGS = 10;
export const B1000_MASTER_WORDS = 1000;

export type B1000Outbound = 'authority' | 'website';
export interface B1000Tier {
  tier: 1 | 2 | 3 | 4; label: string; sites: number; words: number; layers: number[];
  keywordRole: 'seed' | 'primary' | 'sub_primary' | 'secondary';
  roleLabel: string;
  // customer_page = the anchor points to the customer's page of the line; upper_tier = to a blog of the tier above
  targetKind: 'customer_page' | 'upper_tier';
  outbound: B1000Outbound;
  // manual = the team publishes it on the public platform and enters the URL; network = published through the Openink network API (one blog per site per day)
  publish: 'manual' | 'network';
}
const range = (a: number, b: number): number[] => Array.from({ length: b - a + 1 }, (_, i) => a + i);

export const B1000_TIERS: B1000Tier[] = [
  { tier: 1, label: 'Tier 1', sites: 15, words: 1200, layers: [35], keywordRole: 'seed', roleLabel: 'Seed keyword', targetKind: 'customer_page', outbound: 'authority', publish: 'manual' },
  { tier: 2, label: 'Tier 2', sites: 20, words: 1000, layers: range(36, 41), keywordRole: 'primary', roleLabel: 'Primary keyword', targetKind: 'upper_tier', outbound: 'website', publish: 'network' },
  { tier: 3, label: 'Tier 3', sites: 30, words: 800, layers: range(42, 47), keywordRole: 'sub_primary', roleLabel: 'Sub-primary keyword', targetKind: 'upper_tier', outbound: 'website', publish: 'network' },
  { tier: 4, label: 'Tier 4', sites: 100, words: 600, layers: range(48, 59), keywordRole: 'secondary', roleLabel: 'Secondary keyword', targetKind: 'upper_tier', outbound: 'website', publish: 'network' },
];
export const B1000_SITE_TOTAL = B1000_TIERS.reduce((n, t) => n + t.sites, 0); // 165
export const B1000_BLOGS = B1000_TIERS.reduce((n, t) => n + t.sites * B1000_LINES, 0) + B1000_MASTER_BLOGS; // 1000

export const B1000_DAYS: { day: number; to?: number; title: string; what: string }[] = [
  { day: 1, title: 'Profile setup', what: 'Account + Verified Author, 6 different keywords and 6 different website pages.' },
  { day: 2, title: 'Topical Authority', what: 'Cluster sheet: the Primary, Sub-primary and Secondary keywords of every line.' },
  { day: 3, to: 4, title: 'Blog cluster check and updates', what: 'Errors in the cluster are found and fixed before anything is published.' },
  { day: 5, title: 'Master blogs', what: '10 master blogs (1000 words) on the customer\'s website; the last cluster check and updates are done the same day.' },
  { day: 6, to: 30, title: 'Blog publishing (Layers 35-59)', what: 'One Layer per day; each Layer is uploaded as one Word file, checked and published.' },
];

export const isB1000Layer = (layer: number): boolean => layer >= B1000_FIRST_LAYER && layer <= B1000_LAST_LAYER;
export const dayOfLayer = (layer: number): number => layer - B1000_FIRST_LAYER + 6;
export const tierOfLayer = (layer: number): B1000Tier | null => B1000_TIERS.find((t) => t.layers.includes(layer)) || null;
export const blogsOfTier = (t: B1000Tier): number => t.sites * B1000_LINES;

// A block = the blogs of one Layer inside a tier: some lines (0-based) on the sites [siteFrom, siteTo) (0-based).
export interface B1000Block { layer: number; lines: number[]; siteFrom: number; siteTo: number }
export function tierBlocks(t: B1000Tier): B1000Block[] {
  const all = range(0, B1000_LINES - 1);
  if (t.tier === 1) return [{ layer: t.layers[0], lines: all, siteFrom: 0, siteTo: t.sites }];
  if (t.tier === 4) return [
    ...all.map((l) => ({ layer: 48 + l, lines: [l], siteFrom: 0, siteTo: 50 })),   // Layers 48-53: the first 50 sites ("app"), one line a Layer
    ...all.map((l) => ({ layer: 54 + l, lines: [l], siteFrom: 50, siteTo: 100 })), // Layers 54-59: the last 50 sites ("site")
  ];
  return all.map((l) => ({ layer: t.layers[l], lines: [l], siteFrom: 0, siteTo: t.sites }));
}
const blockSize = (b: B1000Block): number => b.lines.length * (b.siteTo - b.siteFrom);
// Tier blogs of one Layer (the master blogs of Layer 59 are counted by blogsPerLayer only).
export const tierBlogsOfLayer = (layer: number): number => { const t = tierOfLayer(layer); return t ? tierBlocks(t).filter((b) => b.layer === layer).reduce((n, b) => n + blockSize(b), 0) : 0; };
export const blogsPerLayer = (layer: number): number => tierBlogsOfLayer(layer) + (layer === B1000_MASTER_LAYER ? B1000_MASTER_BLOGS : 0);
export const wordsOfLayer = (layer: number): number => tierOfLayer(layer)?.words ?? 0;

// First blog number of each tier: Tier 1 = 1..90, Tier 2 = 91..210, Tier 3 = 211..390, Tier 4 = 391..990, Master = 991..1000. Inside a tier the blogs follow the Layers.
export function tierOffset(tier: number): number { let n = 0; for (const t of B1000_TIERS) { if (t.tier === tier) return n; n += blogsOfTier(t); } return n; }
export const MASTER_OFFSET = B1000_TIERS.reduce((n, t) => n + blogsOfTier(t), 0);

export interface B1000Slot {
  blogNo: number; kind: 'tier' | 'master'; tier: number; layerNo: number; day: number;
  line: number; // 1..6 (keyword + page pair)
  siteNo: number | null; // 1..sites of the tier (null for master blogs)
  wordTarget: number; keywordRole: string; targetKind: 'customer_page' | 'upper_tier'; outbound: B1000Outbound;
  parentNo: number | null; // blog number of the upper-tier blog this one links to
}

export function planSlots(): B1000Slot[] {
  const out: B1000Slot[] = [];
  const noOf = new Map<string, number>(); // tier:line:site (0-based) -> blog number
  for (const t of B1000_TIERS) {
    let n = tierOffset(t.tier);
    for (const b of tierBlocks(t)) for (const line of b.lines) for (let site = b.siteFrom; site < b.siteTo; site++) { n++; noOf.set(`${t.tier}:${line}:${site}`, n); }
  }
  for (const t of B1000_TIERS) {
    const up = B1000_TIERS.find((x) => x.tier === t.tier - 1) || null;
    for (const b of tierBlocks(t)) for (const line of b.lines) for (let site = b.siteFrom; site < b.siteTo; site++) {
      out.push({
        blogNo: noOf.get(`${t.tier}:${line}:${site}`)!, kind: 'tier', tier: t.tier, layerNo: b.layer, day: dayOfLayer(b.layer), line: line + 1, siteNo: site + 1, wordTarget: t.words,
        keywordRole: t.keywordRole, targetKind: t.targetKind, outbound: t.outbound, parentNo: up ? noOf.get(`${up.tier}:${line}:${site % up.sites}`)! : null,
      });
    }
  }
  for (let i = 0; i < B1000_MASTER_BLOGS; i++) {
    out.push({ blogNo: MASTER_OFFSET + i + 1, kind: 'master', tier: 0, layerNo: B1000_MASTER_LAYER, day: B1000_MASTER_DAY, line: (i % B1000_LINES) + 1, siteNo: null, wordTarget: B1000_MASTER_WORDS, keywordRole: 'seed', targetKind: 'customer_page', outbound: 'authority', parentNo: null });
  }
  return out.sort((a, b) => a.blogNo - b.blogNo);
}

// Self-check of a slot list (also run on the stored rows): counts, 6 blogs per site, no line twice on a site, one blog per network site per Layer, links go to the same line one tier up and are spread evenly.
export function checkSlots(rows: B1000Slot[]): string[] {
  const problems: string[] = [];
  if (rows.length !== B1000_BLOGS) problems.push(`${rows.length} blogs, expected ${B1000_BLOGS}`);
  const byNo = new Map(rows.map((r) => [r.blogNo, r]));
  if (byNo.size !== rows.length) problems.push('a blog number is used twice');
  for (const t of B1000_TIERS) {
    const rs = rows.filter((r) => r.tier === t.tier);
    if (rs.length !== blogsOfTier(t)) problems.push(`${t.label} has ${rs.length} blogs, expected ${blogsOfTier(t)}`);
    const per = new Map<number, Set<number>>();
    for (const r of rs) { if (!per.has(r.siteNo!)) per.set(r.siteNo!, new Set()); per.get(r.siteNo!)!.add(r.line); }
    if (per.size !== t.sites) problems.push(`${t.label} uses ${per.size} sites, expected ${t.sites}`);
    for (const [s, ls] of per) if (ls.size !== B1000_LINES) problems.push(`${t.label} site ${s} has ${ls.size} different lines, expected ${B1000_LINES}`);
    for (const l of t.layers) {
      const here = rs.filter((r) => r.layerNo === l); const n = here.length;
      if (n !== tierBlogsOfLayer(l)) problems.push(`Layer ${l} has ${n} blogs, expected ${tierBlogsOfLayer(l)}`);
      // The network sites take one article per author per site per day: no site twice in a Layer (Tier 1 is published by hand).
      if (t.publish === 'network' && new Set(here.map((r) => r.siteNo)).size !== n) problems.push(`Layer ${l}: a site has more than one blog on the same day`);
    }
    if (t.tier > 1) {
      const inbound = new Map<number, number>();
      for (const r of rs) {
        const p = r.parentNo ? byNo.get(r.parentNo) : undefined;
        if (!p || p.tier !== t.tier - 1) { problems.push(`blog ${r.blogNo}: no parent in the tier above`); continue; }
        if (p.line !== r.line) problems.push(`blog ${r.blogNo}: parent ${p.blogNo} is on another line`);
        inbound.set(p.blogNo, (inbound.get(p.blogNo) || 0) + 1);
      }
      const up = rows.filter((r) => r.tier === t.tier - 1);
      const counts = up.map((u) => inbound.get(u.blogNo) || 0);
      if (counts.some((c) => c === 0)) problems.push(`${t.label}: ${counts.filter((c) => c === 0).length} blog(s) of the tier above get no link`);
      if (counts.length && Math.max(...counts) - Math.min(...counts) > 1) problems.push(`${t.label}: links are not spread evenly (${Math.min(...counts)}-${Math.max(...counts)} per blog)`);
    }
  }
  const masters = rows.filter((r) => r.kind === 'master');
  if (masters.length !== B1000_MASTER_BLOGS) problems.push(`Master blogs: expected ${B1000_MASTER_BLOGS}`);
  if (masters.some((r) => r.layerNo !== B1000_MASTER_LAYER)) problems.push(`Master blogs belong on Layer ${B1000_MASTER_LAYER}`);
  if (masters.some((r) => r.day !== B1000_MASTER_DAY)) problems.push(`Master blogs are published on Day ${B1000_MASTER_DAY}`);
  return problems.slice(0, 20);
}

// ---- the registration rule: 6 different keywords and 6 different pages ----
export const normKeyword = (s: string): string => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const normPage = (s: string): string => String(s ?? '').trim().toLowerCase().replace(/#.*$/, '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, '');
export function repeated(list: string[], key: (s: string) => string): string[] {
  const seen = new Set<string>(); const rep: string[] = [];
  for (const x of list) { const k = key(x); if (!k) continue; if (seen.has(k) && !rep.some((r) => key(r) === k)) rep.push(x); seen.add(k); }
  return rep;
}
export function pairProblems(keywords: string[], pages: string[]): string[] {
  const out: string[] = [];
  if (keywords.length !== B1000_LINES) out.push(`needs exactly ${B1000_LINES} seed keywords (found ${keywords.length})`);
  if (pages.length !== B1000_LINES) out.push(`needs exactly ${B1000_LINES} website pages (found ${pages.length})`);
  const rk = repeated(keywords, normKeyword); if (rk.length) out.push(`keywords repeat: ${rk.join(', ')}`);
  const rp = repeated(pages, normPage); if (rp.length) out.push(`pages repeat: ${rp.join(', ')}`);
  return out;
}
