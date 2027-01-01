
// Backlinks 1000 / 750 / 500 / 250 (Layers 37-55): PURE plan rules (no Nest / DB imports, unit-testable).
//
//   Backlinks 1000  Layers 37-42   Layer 37 = Plan, Layers 38-42 = Tier 1..5
//   Backlinks 750   Layers 43-47   Layer 43 = Plan, Layers 44-47 = Tier 2..5
//   Backlinks 500   Layers 48-51   Layer 48 = Plan, Layers 49-51 = Tier 3..5
//   Backlinks 250   Layers 52-55   Layer 52 = Plan, Layers 53-55 = Tier 3..5
//
// The Plan Layer plans the month, executes the plan and creates the Topical Authority Cluster Template (one row per blog: site, line, Layer, day, keyword role,
// the blog it links to). It runs on Days 1-5 and publishes nothing. Every other Layer is one Tier: the blogs of that Tier, published on Day 6 onwards.
//
// The Tiers use fixed site lists (b1000-sites.ts): Tier 1 = 15 public platforms (published by the team), Tier 2 = 60 main sites, Tier 3 = 60 "app." sites,
// Tier 4 = 60 "site." sites, Tier 5 = 5 web / blog sites. Blogs of a Tier = sites x blogs per site; blogs per site = the lines (keyword + page pairs) the Tier uses.
// One blog per site per day, so a Tier runs for "blogs per site" days and the next Tier starts the day after. The Tier nearest the customer (the first Tier of
// the plan) links to the customer's page of the line; every other blog links to the blog of the same line one Tier up, spread evenly.

export const B1000_FIRST_LAYER = 37;
export const B1000_LAST_LAYER = 55;
export const B1000_START_DAY = 6; // first publishing day (Days 1-5: profile setup, Topical Authority Cluster Template, cluster check)

export type B1000Outbound = 'authority' | 'website';
export type B1000Role = 'seed' | 'primary' | 'sub_primary' | 'secondary';
export interface B1000Tier {
  tier: 1 | 2 | 3 | 4 | 5; label: string; group: string; sites: number; perSite: number; words: number; layer: number; startDay: number; endDay: number;
  keywordRole: B1000Role; roleLabel: string;
  // customer_page = the anchor points to the customer's page of the line; upper_tier = to a blog of the tier above
  targetKind: 'customer_page' | 'upper_tier';
  outbound: B1000Outbound;
  // manual = the team publishes it on the public platform and enters the URL; network = published through the Openink network API (one blog per site per day)
  publish: 'manual' | 'network';
}
export interface B1000Variant {
  id: 'backlinks_1000' | 'backlinks_750' | 'backlinks_500' | 'backlinks_250'; label: string; lines: number; planLayer: number; firstLayer: number; lastLayer: number; tiers: B1000Tier[];
}

export const TIER_SITES: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 15, 2: 60, 3: 60, 4: 60, 5: 5 };
const TIER_WORDS: Record<number, number> = { 1: 1200, 2: 1000, 3: 800, 4: 600, 5: 500 };
const TIER_GROUP: Record<number, string> = { 1: 'public platforms', 2: 'main sites', 3: 'app sites', 4: 'site sites', 5: 'web / blog sites' };
const TIER_ROLE: Record<number, B1000Role> = { 1: 'seed', 2: 'primary', 3: 'sub_primary', 4: 'secondary', 5: 'secondary' };
const ROLE_LABEL: Record<B1000Role, string> = { seed: 'Seed keyword', primary: 'Primary keyword', sub_primary: 'Sub-primary keyword', secondary: 'Secondary keyword' };

// spec = [tier, blogs in that tier] in publishing order; the plan Layer is firstLayer, the tiers follow on the next Layers, each starting the day after the one before ends.
function build(id: B1000Variant['id'], label: string, firstLayer: number, spec: [1 | 2 | 3 | 4 | 5, number][]): B1000Variant {
  let layer = firstLayer + 1; let day = B1000_START_DAY;
  const tiers = spec.map(([tier, blogs], i): B1000Tier => {
    const sites = TIER_SITES[tier]; const perSite = blogs / sites;
    if (!Number.isInteger(perSite) || perSite < 1) throw new Error(`${label} Tier ${tier}: ${blogs} blogs do not divide over ${sites} sites`);
    const role = i === 0 ? 'seed' : TIER_ROLE[tier];
    const t: B1000Tier = {
      tier, label: `Tier ${tier}`, group: TIER_GROUP[tier], sites, perSite, words: TIER_WORDS[tier], layer: layer++, startDay: day, endDay: day + perSite - 1,
      keywordRole: role, roleLabel: ROLE_LABEL[role], targetKind: i === 0 ? 'customer_page' : 'upper_tier', outbound: i === 0 ? 'authority' : 'website', publish: tier === 1 ? 'manual' : 'network',
    };
    day += perSite;
    return t;
  });
  return { id, label, planLayer: firstLayer, firstLayer, lastLayer: layer - 1, lines: Math.max(...tiers.map((t) => t.perSite)), tiers };
}
export const V1000 = build('backlinks_1000', 'Backlinks 1000', 37, [[1, 75], [2, 300], [3, 300], [4, 300], [5, 25]]);
export const V750 = build('backlinks_750', 'Backlinks 750', 43, [[2, 240], [3, 240], [4, 240], [5, 30]]);
export const V500 = build('backlinks_500', 'Backlinks 500', 48, [[3, 240], [4, 240], [5, 20]]);
export const V250 = build('backlinks_250', 'Backlinks 250', 52, [[3, 120], [4, 120], [5, 10]]);
export const B1000_VARIANTS: B1000Variant[] = [V1000, V750, V500, V250];

export const variantOfPlan = (plan: string | null | undefined): B1000Variant | null => B1000_VARIANTS.find((v) => v.id === plan) || null;
export const variantOfLayer = (layer: number): B1000Variant | null => B1000_VARIANTS.find((v) => layer >= v.firstLayer && layer <= v.lastLayer) || null;
export const isB1000Layer = (layer: number, v?: B1000Variant): boolean => (v ? layer >= v.firstLayer && layer <= v.lastLayer : layer >= B1000_FIRST_LAYER && layer <= B1000_LAST_LAYER);
export const isPlanLayer = (layer: number): boolean => B1000_VARIANTS.some((v) => v.planLayer === layer);
export const tierOfLayer = (layer: number, v: B1000Variant = V1000): B1000Tier | null => v.tiers.find((t) => t.layer === layer) || null;
export const blogsOfTier = (t: B1000Tier): number => t.sites * t.perSite;
export const variantBlogs = (v: B1000Variant): number => v.tiers.reduce((n, t) => n + blogsOfTier(t), 0);
export const B1000_SITE_TOTAL = (Object.values(TIER_SITES) as number[]).reduce((a, b) => a + b, 0); // 200
export const tierBlogsOfLayer = (layer: number, v: B1000Variant = V1000): number => { const t = tierOfLayer(layer, v); return t ? blogsOfTier(t) : 0; };
export const blogsPerLayer = tierBlogsOfLayer;
export const wordsOfLayer = (layer: number, v: B1000Variant = V1000): number => tierOfLayer(layer, v)?.words ?? 0;
export const dayOfBlog = (t: B1000Tier, line: number): number => t.startDay + line - 1; // line 1 on the first day of the Tier, line 2 on the next ...

export interface B1000Slot {
  blogNo: number; kind: 'tier' | 'master'; tier: number; layerNo: number; day: number;
  line: number; // 1..perSite of the Tier (keyword + page pair)
  siteNo: number | null; // 1..sites of the tier
  wordTarget: number; keywordRole: string; targetKind: 'customer_page' | 'upper_tier'; outbound: B1000Outbound;
  parentNo: number | null; // blog number of the upper-tier blog this one links to
}

// The upper blog of (line, site): the same line (a line beyond the upper tier's lines wraps round and moves one site on), the site spread evenly over the upper sites.
function upperOf(t: B1000Tier, up: B1000Tier, line: number, site: number): { line: number; site: number } {
  const s0 = site - 1;
  const base = t.sites < up.sites ? s0 * Math.floor(up.sites / t.sites) : s0 % up.sites;
  const wrap = Math.floor((line - 1) / up.perSite);
  return { line: ((line - 1) % up.perSite) + 1, site: ((base + wrap) % up.sites) + 1 };
}

export function planSlots(v: B1000Variant = V1000): B1000Slot[] {
  const out: B1000Slot[] = [];
  const noOf = new Map<string, number>(); // tier:line:site -> blog number (inside a tier the blogs follow the lines, then the sites)
  let n = 0;
  for (const t of v.tiers) for (let line = 1; line <= t.perSite; line++) for (let site = 1; site <= t.sites; site++) noOf.set(`${t.tier}:${line}:${site}`, ++n);
  v.tiers.forEach((t, i) => {
    const up = i > 0 ? v.tiers[i - 1] : null;
    for (let line = 1; line <= t.perSite; line++) for (let site = 1; site <= t.sites; site++) {
      const u = up ? upperOf(t, up, line, site) : null;
      out.push({
        blogNo: noOf.get(`${t.tier}:${line}:${site}`)!, kind: 'tier', tier: t.tier, layerNo: t.layer, day: dayOfBlog(t, line), line, siteNo: site, wordTarget: t.words,
        keywordRole: t.keywordRole, targetKind: t.targetKind, outbound: t.outbound, parentNo: u && up ? noOf.get(`${up.tier}:${u.line}:${u.site}`)! : null,
      });
    }
  });
  return out.sort((a, b) => a.blogNo - b.blogNo);
}

// Self-check of a slot list (also run on the stored rows): counts, blogs per site, no line twice on a site, one blog per network site per day, links go to the same line one tier up and are spread evenly.
export function checkSlots(rows: B1000Slot[], v: B1000Variant = V1000): string[] {
  const problems: string[] = [];
  if (rows.length !== variantBlogs(v)) problems.push(`${rows.length} blogs, expected ${variantBlogs(v)}`);
  const byNo = new Map(rows.map((r) => [r.blogNo, r]));
  if (byNo.size !== rows.length) problems.push('a blog number is used twice');
  v.tiers.forEach((t, i) => {
    const rs = rows.filter((r) => r.tier === t.tier);
    if (rs.length !== blogsOfTier(t)) problems.push(`${t.label} has ${rs.length} blogs, expected ${blogsOfTier(t)}`);
    const per = new Map<number, Set<number>>();
    for (const r of rs) { if (!per.has(r.siteNo!)) per.set(r.siteNo!, new Set()); per.get(r.siteNo!)!.add(r.line); }
    if (per.size !== t.sites) problems.push(`${t.label} uses ${per.size} sites, expected ${t.sites}`);
    for (const [s, ls] of per) if (ls.size !== t.perSite) problems.push(`${t.label} site ${s} has ${ls.size} different lines, expected ${t.perSite}`);
    if (rs.some((r) => r.layerNo !== t.layer)) problems.push(`${t.label} belongs on Layer ${t.layer}`);
    if (rs.some((r) => r.day < t.startDay || r.day > t.endDay)) problems.push(`${t.label} runs on Days ${t.startDay}-${t.endDay}`);
    // The network sites take one article per author per site per day: no site twice on a day (Tier 1 is published by hand).
    if (t.publish === 'network' && new Set(rs.map((r) => `${r.siteNo}:${r.day}`)).size !== rs.length) problems.push(`${t.label}: a site has more than one blog on the same day`);
    const up = i > 0 ? v.tiers[i - 1] : null;
    if (!up) { if (rs.some((r) => r.parentNo !== null || r.targetKind !== 'customer_page')) problems.push(`${t.label} is the first Tier of the plan and links to the customer's page`); return; }
    const inbound = new Map<number, number>();
    for (const r of rs) {
      const p = r.parentNo ? byNo.get(r.parentNo) : undefined;
      if (!p || p.tier !== up.tier) { problems.push(`blog ${r.blogNo}: no parent in the tier above`); continue; }
      if (p.line !== ((r.line - 1) % up.perSite) + 1) problems.push(`blog ${r.blogNo}: parent ${p.blogNo} is on another line`);
      inbound.set(p.blogNo, (inbound.get(p.blogNo) || 0) + 1);
    }
    const counts = rows.filter((r) => r.tier === up.tier).map((u) => inbound.get(u.blogNo) || 0);
    if (blogsOfTier(t) >= blogsOfTier(up)) {
      // a wider tier feeds the one above it: every upper blog gets a link and the links are spread evenly
      if (counts.some((c) => c === 0)) problems.push(`${t.label}: ${counts.filter((c) => c === 0).length} blog(s) of the tier above get no link`);
      if (counts.length && Math.max(...counts) - Math.min(...counts) > 1) problems.push(`${t.label}: links are not spread evenly (${Math.min(...counts)}-${Math.max(...counts)} per blog)`);
    } else if (counts.length && Math.max(...counts) > 1) problems.push(`${t.label}: a blog of the tier above gets more than one link`);
  });
  return problems.slice(0, 20);
}

// ---- the registration rule: one keyword + page pair per line, every keyword and every page different ----
export const normKeyword = (s: string): string => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const normPage = (s: string): string => String(s ?? '').trim().toLowerCase().replace(/#.*$/, '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, '');
export function repeated(list: string[], key: (s: string) => string): string[] {
  const seen = new Set<string>(); const rep: string[] = [];
  for (const x of list) { const k = key(x); if (!k) continue; if (seen.has(k) && !rep.some((r) => key(r) === k)) rep.push(x); seen.add(k); }
  return rep;
}
export function pairProblems(keywords: string[], pages: string[], lines = V1000.lines): string[] {
  const out: string[] = [];
  if (keywords.length !== lines) out.push(`needs exactly ${lines} seed keywords (found ${keywords.length})`);
  if (pages.length !== lines) out.push(`needs exactly ${lines} website pages (found ${pages.length})`);
  const rk = repeated(keywords, normKeyword); if (rk.length) out.push(`keywords repeat: ${rk.join(', ')}`);
  const rp = repeated(pages, normPage); if (rp.length) out.push(`pages repeat: ${rp.join(', ')}`);
  return out;
}

// What a month looks like, for the overview and the customer text.
export const daysOf = (v: B1000Variant): { day: number; to?: number; title: string; what: string }[] => [
  { day: 1, title: 'Profile setup', what: `Account + Verified Author, ${v.lines} different keywords and ${v.lines} different website pages.` },
  { day: 2, title: `Plan Layer ${v.planLayer}: Topical Authority Cluster Template`, what: 'The plan is made and run, and the Topical Authority Cluster Template is created: every blog with its site, line, Layer, day, keyword role and the blog it links to.' },
  { day: 3, to: 5, title: 'Cluster check and updates', what: 'Errors in the cluster are found and fixed before anything is published.' },
  ...v.tiers.map((t) => ({ day: t.startDay, to: t.endDay > t.startDay ? t.endDay : undefined, title: `${t.label} (Layer ${t.layer})`, what: `${blogsOfTier(t)} blogs, ${t.perSite} on each of ${t.sites} ${t.group}, ${t.words} words, one blog per site per day.` })),
];

// Name, blog count, first day and day text of a Layer of any Backlinks plan. Each plan has its own Layers, so the registry rows and these labels always agree.
export function layerLabel(v: B1000Variant, layer: number): { name: string; expected: number; day: number; dayLabel: string; note: string } {
  if (layer === v.planLayer) return {
    name: `${v.label} - Plan (Topical Authority Cluster Template)`, expected: 0, day: 1, dayLabel: 'Days 1-5',
    note: `Plan Layer of ${v.label}: plans the month, runs the plan and creates the Topical Authority Cluster Template (${variantBlogs(v)} blogs: site, line, Layer, day, keyword role, link target). Publishes nothing. ${v.lines} different keywords and ${v.lines} different website pages from the customer.`,
  };
  const t = tierOfLayer(layer, v);
  if (!t) return { name: `${v.label} - Layer ${layer}`, expected: 0, day: 1, dayLabel: '', note: '' };
  const days = t.endDay > t.startDay ? `Days ${t.startDay}-${t.endDay}` : `Day ${t.startDay}`;
  const how = t.publish === 'manual' ? 'One Word file; checked, then published by the team on the public platforms and the URLs are entered in the table (not through the network API).' : 'One Word file per Layer; checked, then published through the network article API.';
  return {
    name: `${v.label} - ${t.label} (${t.group})`, expected: blogsOfTier(t), day: t.startDay, dayLabel: days,
    note: `${blogsOfTier(t)} blogs (${t.perSite} on each of the ${t.sites} ${t.group}), ${t.words} words each, ${days}: ${t.roleLabel} as anchor, links to ${t.targetKind === 'customer_page' ? "the customer's page of the line" : 'a blog of the same line one tier up'}. ${how}`,
  };
}
// Rows for the Layer registry (Layers 37-55).
export function backlinkLayerRows(): { layer: number; key: string; name: string; expected: number; day: number; dayLabel: string; note: string }[] {
  const out: { layer: number; key: string; name: string; expected: number; day: number; dayLabel: string; note: string }[] = [];
  for (const v of B1000_VARIANTS) for (let l = v.firstLayer; l <= v.lastLayer; l++) {
    const x = layerLabel(v, l); const t = tierOfLayer(l, v);
    out.push({ layer: l, key: `${v.id}_${l === v.planLayer ? 'plan' : 'tier_' + t!.tier}`, ...x });
  }
  return out;
}
