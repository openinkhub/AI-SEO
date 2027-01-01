// The Master sheet of publishing sites: every site the Engine publishes on, and the Layers that use it. PURE (data only, no Nest / DB imports).
import { NETWORK_SITES } from './sites';
import { hostOf, rootOf } from './site-metrics';
import { GUEST_SITE_LISTS } from '../layers/guest-sites';
import { B1000_SITES } from '../layers/b1000-sites';
import { B1000_TIERS, V500, tierBlocks } from '../layers/backlinks1000';
import { SITE_COUNTS, siteFor } from '../layers/cluster.sites';

export interface MasterSite {
  host: string; url: string; name: string; root: string;
  kind: 'public platform' | 'main' | 'app' | 'site' | 'web' | 'blog';
  network: boolean; // one of the 150 Openink network sites (published through the network API)
  layers: number[]; use: string[];
}

const GUEST_NAME: Record<number, string> = { 31: 'International Guest Post 10', 32: 'Guest Post 20', 33: 'Guest Post 30', 34: 'Guest Post 60', 35: 'Guest Post 5' };
const rangeText = (ls: number[]): string => { const s = [...ls].sort((a, b) => a - b); return s.length > 1 ? `${s[0]}-${s[s.length - 1]}` : String(s[0]); };

export function buildMaster(): MasterSite[] {
  const by = new Map<string, MasterSite>();
  const net = new Set(NETWORK_SITES.map((s) => hostOf(s.site)));
  const get = (url: string, name?: string): MasterSite => {
    const host = hostOf(url);
    let m = by.get(host);
    if (!m) {
      const first = host.split('.')[0];
      const root = rootOf(host);
      const kind = root !== host ? first : net.has(host) ? 'main' : 'public platform';
      m = { host, url: `https://${host}`, name: name || NETWORK_SITES.find((s) => hostOf(s.site) === host)?.name || host, root, kind: kind as MasterSite['kind'], network: net.has(host), layers: [], use: [] };
      by.set(host, m);
    }
    return m;
  };
  const mark = (url: string, layers: number[], use: string, name?: string) => {
    const m = get(url, name);
    for (const l of layers) if (!m.layers.includes(l)) m.layers.push(l);
    m.use.push(use);
  };
  // The 150 network sites first, so every one is listed even if no Layer uses it.
  for (const s of NETWORK_SITES) get(s.site, s.name);
  // Layers 18-20: the 930-article cluster (Tier 1 = 30 sites, Tier 2 = 30, Tier 3 = 90).
  for (let n = 1; n <= SITE_COUNTS.tier1; n++) { const s = siteFor(1, n); if (s) mark(s.url, [18], `Layer 18 · Tier 1 site ${n}`, s.name); }
  for (let n = 1; n <= SITE_COUNTS.tier2; n++) { const s = siteFor(2, n); if (s) mark(s.url, [19], `Layer 19 · Tier 2 site ${n}`, s.name); }
  for (let n = 1; n <= SITE_COUNTS.tier3; n++) { const s = siteFor(3, n); if (s) mark(s.url, [20], `Layer 20 · Tier 3 site ${n}`, s.name); }
  // Guest Post: the 10 / 20 / 40 / 60 lists (each list contains the one before it).
  for (const [layer, list] of Object.entries(GUEST_SITE_LISTS)) list.forEach((u, i) => mark(u, [Number(layer)], `Layer ${layer} · ${GUEST_NAME[Number(layer)]} · site ${i + 1}`));
  // Backlinks 1000.
  for (const t of B1000_TIERS) {
    const list = B1000_SITES[t.tier] || [];
    list.forEach((u, i) => {
      const layers = [...new Set(tierBlocks(t).filter((b) => i >= b.siteFrom && i < b.siteTo).map((b) => b.layer))];
      if (layers.length) mark(u, layers, `Backlinks 1000 · ${t.label} · site ${i + 1} (Layer ${rangeText(layers)})`);
    });
  }
  // Backlinks 500 uses the same sites with its own Layer numbers (36-48), so it is listed as a use only (the Layers column stays the Backlinks 1000 one).
  for (const t of V500.tiers) {
    (B1000_SITES[t.tier] || []).forEach((u, i) => {
      const layers = [...new Set(tierBlocks(t, V500).filter((b) => i >= b.siteFrom && i < b.siteTo).map((b) => b.layer))];
      if (layers.length) get(u).use.push(`Backlinks 500 · ${t.label} · site ${i + 1} (Layer ${rangeText(layers)})`);
    });
  }
  const all = [...by.values()];
  for (const m of all) m.layers.sort((a, b) => a - b);
  return all;
}
