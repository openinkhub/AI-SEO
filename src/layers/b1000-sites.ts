import { B1000_TIERS } from './backlinks1000';

// The 165 publishing sites of Backlinks 1000: Tier 1 = 15, Tier 2 = 20, Tier 3 = 30, Tier 4 = 100 (one https address each, no site twice anywhere).
// The Admin supplies the lists; until then a tier shows "0 of N sites" in the plan check and the blogs of that tier cannot be published.
export const B1000_SITES: Record<1 | 2 | 3 | 4, string[]> = {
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
  2: [],
  3: [],
  4: [],
};

const hostKey = (u: string): string => u.trim().toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, '');

export function siteOf(tier: number, siteNo: number | null): string | null {
  if (!siteNo || tier < 1 || tier > 4) return null;
  return B1000_SITES[tier as 1 | 2 | 3 | 4][siteNo - 1] || null;
}

// Per tier: how many sites are loaded and how many are needed; plus problems (bad address, a site used twice in a tier or in two tiers).
export function checkB1000Sites(lists: Record<number, string[]> = B1000_SITES): { tiers: { tier: number; have: number; need: number }[]; problems: string[]; complete: boolean } {
  const problems: string[] = []; const seen = new Map<string, string>();
  const tiers = B1000_TIERS.map((t) => {
    const list = lists[t.tier] || [];
    list.forEach((u, i) => {
      if (!/^https:\/\/[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(\/\S*)?$/i.test(u)) problems.push(`Tier ${t.tier} site ${i + 1}: not a full https address (${u})`);
      const k = hostKey(u); const p = seen.get(k);
      if (p) problems.push(`Tier ${t.tier} site ${i + 1} repeats ${p}`); else seen.set(k, `Tier ${t.tier} site ${i + 1}`);
    });
    if (list.length > t.sites) problems.push(`Tier ${t.tier} has ${list.length} sites, only ${t.sites} are used`);
    return { tier: t.tier, have: list.length, need: t.sites };
  });
  return { tiers, problems: problems.slice(0, 20), complete: tiers.every((x) => x.have === x.need) && problems.length === 0 };
}
