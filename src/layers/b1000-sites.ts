
import { NETWORK_SITES } from '../network/sites';
import { GUEST_SITES_5 } from './guest-sites';
import { TIER_SITES } from './backlinks1000';

// The 200 publishing sites of the Backlinks plans: Tier 1 = 15 public platforms, Tier 2 = 60 main sites, Tier 3 = 60 "app." sites, Tier 4 = 60 "site." sites,
// Tier 5 = 5 web / blog sites (one https address each, no site twice anywhere). Tiers 2-5 are the Openink network sites (184 + openinkhub.io = 185 + the 15 platforms).
const httpsOf = (host: string): string => `https://${host}`;
const hostOf = (u: string): string => { try { return new URL(u).hostname.toLowerCase(); } catch { return u.toLowerCase(); } };
const hostKey = (u: string): string => hostOf(u).replace(/^www\./, '');

// Tier 5 = the same five sites as Guest Post 5.
const WEB_HOSTS = new Set(GUEST_SITES_5.map(hostOf));
// The network's 184 sites plus openinkhub.io (published through its own direct call, not the network API).
const ALL_HOSTS: string[] = [...NETWORK_SITES.map((s) => hostOf(s.site)), 'openinkhub.io'];
const MAIN_HOSTS = ALL_HOSTS.filter((h) => !h.startsWith('app.') && !h.startsWith('site.') && !WEB_HOSTS.has(h));

export const B1000_SITES: Record<1 | 2 | 3 | 4 | 5, string[]> = {
  // Tier 1 (15), from Bulk_DA_PA_15_premium_sites.xlsx supplied by the Admin 2026-12-23 (DA / PA at that date in brackets).
  1: [
    'https://sites.google.com', // 96 / 85
    'https://blogger.com', // 91 / 84
    'https://wordpress.com', // 94 / 100
    'https://medium.com', // 95 / 85
    'https://substack.com', // 92 / 80
    'https://notion.so', // 86 / 71
    'https://strikingly.com', // 87 / 66
    'https://pearltrees.com', // 86 / 65
    'https://hashnode.com', // 63 / 69
    'https://beehiiv.com', // 81 / 68
    'https://livejournal.com', // 60 / 67
    'https://writeupcafe.com', // 62 / 59
    'https://justpaste.it', // 91 / 67
    'https://weebly.com', // 55 / 65
    'https://misar.blog', // 16 / 36
  ],
  2: MAIN_HOSTS.map(httpsOf), // 60 main sites (the last one, openinkhub.io, through its direct call)
  3: MAIN_HOSTS.map((h) => httpsOf(`app.${h}`)).filter((u) => ALL_HOSTS.includes(hostOf(u))), // their "app." twins
  4: MAIN_HOSTS.map((h) => httpsOf(`site.${h}`)).filter((u) => ALL_HOSTS.includes(hostOf(u))), // their "site." twins
  5: [...GUEST_SITES_5], // 5 web / blog sites
};

export function siteOf(tier: number, siteNo: number | null): string | null {
  if (!siteNo || tier < 1 || tier > 5) return null;
  return B1000_SITES[tier as 1 | 2 | 3 | 4 | 5][siteNo - 1] || null;
}

// Per tier: how many sites are loaded and how many are needed; plus problems (bad address, a site used twice in a tier or in two tiers).
export function checkB1000Sites(lists: Record<number, string[]> = B1000_SITES): { tiers: { tier: number; have: number; need: number }[]; problems: string[]; complete: boolean } {
  const problems: string[] = []; const seen = new Map<string, string>();
  const tiers = ([1, 2, 3, 4, 5] as const).map((tier) => {
    const list = lists[tier] || [];
    list.forEach((u, i) => {
      if (!/^https:\/\/[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(\/\S*)?$/i.test(u)) problems.push(`Tier ${tier} site ${i + 1}: not a full https address (${u})`);
      const k = hostKey(u); const p = seen.get(k);
      if (p) problems.push(`Tier ${tier} site ${i + 1} repeats ${p}`); else seen.set(k, `Tier ${tier} site ${i + 1}`);
    });
    if (list.length > TIER_SITES[tier]) problems.push(`Tier ${tier} has ${list.length} sites, only ${TIER_SITES[tier]} are used`);
    return { tier, have: list.length, need: TIER_SITES[tier] };
  });
  return { tiers, problems: problems.slice(0, 20), complete: tiers.every((x) => x.have === x.need) && problems.length === 0 };
}
