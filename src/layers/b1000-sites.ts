import { B1000_TIERS } from './backlinks1000';

// The 165 publishing sites of Backlinks 1000: Tier 1 = 15, Tier 2 = 20, Tier 3 = 30, Tier 4 = 100 (one https address each, no site twice anywhere).
// All lists are supplied by the Admin; the plan check shows how many of each tier are loaded.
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
  // Tier 2 (20) = Bulk_DA_PA_20_sites.xlsx; the three root domains are the network's blog. / web. sites of the same family.
  2: [
    'https://startupseo.blog',
    'https://ranklaunch.blog',
    'https://seedtosearch.blog',
    'https://growthserp.blog',
    'https://startupvision.blog',
    'https://signalloom.blog',
    'https://beyondmetrics.blog',
    'https://openinkhub.blog',
    'https://primenarrative.blog',
    'https://nexorapress.blog',
    'https://blog.openinkhub.cloud',
    'https://nextreach.blog',
    'https://startupstack.blog',
    'https://growthscript.blog',
    'https://web.openinkhub.io',
    'https://web.epanipuricart.com',
    'https://worldbuzz.wiki',
    'https://hitenneotia.online',
    'https://crazyshots.in',
    'https://worldbuzz.online',
  ],
  // Tier 3 (30) = Bulk_DA_PA_30_sites.xlsx.
  3: [
    'https://trendnest.buzz',
    'https://buzzchronicle.forum',
    'https://wisdomtrack.study',
    'https://futurebytes.cyou',
    'https://storyforum.sbs',
    'https://exploreworld.surf',
    'https://creativeorbit.space',
    'https://digitalexpress.click',
    'https://modernjournal.living',
    'https://studybeacon.cfd',
    'https://visualstories.pics',
    'https://contentjunction.casa',
    'https://rankquest.cfd',
    'https://creativecasa.homes',
    'https://homejournal.rest',
    'https://restandread.cfd',
    'https://rankquest.sbs',
    'https://trendpilot.cyou',
    'https://growthvision.cfd',
    'https://startupgrowth.online',
    'https://nexorapress.courses',
    'https://primenarrative.site',
    'https://webbuzzdaily.cfd',
    'https://growthserp.store',
    'https://nextreach.quest',
    'https://growthscript.website',
    'https://startupgrowth.cyou',
    'https://dailysurf.cyou',
    'https://blogspace.cyou',
    'https://shopstories.sbs',
  ],
  // Tier 4 (100), as pasted by the Admin 2026-12-23: the first 50 ("app", Layers 48-53) and the last 50 ("site", Layers 54-59). Tiers 2-4 together are exactly the 150 network sites.
  4: [
    'https://app.trendnest.buzz',
    'https://app.buzzchronicle.forum',
    'https://app.wisdomtrack.study',
    'https://app.futurebytes.cyou',
    'https://app.storyforum.sbs',
    'https://app.exploreworld.surf',
    'https://app.creativeorbit.space',
    'https://app.digitalexpress.click',
    'https://app.modernjournal.living',
    'https://app.studybeacon.cfd',
    'https://app.visualstories.pics',
    'https://app.contentjunction.casa',
    'https://app.rankquest.cfd',
    'https://app.creativecasa.homes',
    'https://app.homejournal.rest',
    'https://app.restandread.cfd',
    'https://app.rankquest.sbs',
    'https://app.trendpilot.cyou',
    'https://app.growthvision.cfd',
    'https://app.startupgrowth.online',
    'https://app.nexorapress.courses',
    'https://app.primenarrative.site',
    'https://app.webbuzzdaily.cfd',
    'https://app.growthserp.store',
    'https://app.nextreach.quest',
    'https://app.growthscript.website',
    'https://app.startupgrowth.cyou',
    'https://app.dailysurf.cyou',
    'https://app.blogspace.cyou',
    'https://app.shopstories.sbs',
    'https://app.startupseo.blog',
    'https://app.ranklaunch.blog',
    'https://app.seedtosearch.blog',
    'https://app.growthserp.blog',
    'https://app.startupvision.blog',
    'https://web.openinkhub.cloud',
    'https://app.signalloom.blog',
    'https://app.beyondmetrics.blog',
    'https://app.openinkhub.blog',
    'https://app.primenarrative.blog',
    'https://app.nexorapress.blog',
    'https://app.nextreach.blog',
    'https://app.startupstack.blog',
    'https://app.growthscript.blog',
    'https://app.worldbuzz.wiki',
    'https://app.crazyshots.in',
    'https://app.hitenneotia.online',
    'https://app.worldbuzz.online',
    'https://app.openinkhub.io',
    'https://app.epanipuricart.com',
    'https://site.crazyshots.in',
    'https://site.hitenneotia.online',
    'https://site.worldbuzz.online',
    'https://site.openinkhub.io',
    'https://site.epanipuricart.com',
    'https://site.startupseo.blog',
    'https://site.ranklaunch.blog',
    'https://site.seedtosearch.blog',
    'https://site.growthserp.blog',
    'https://site.startupvision.blog',
    'https://site.openinkhub.cloud',
    'https://site.signalloom.blog',
    'https://site.beyondmetrics.blog',
    'https://site.openinkhub.blog',
    'https://site.primenarrative.blog',
    'https://site.nexorapress.blog',
    'https://site.nextreach.blog',
    'https://site.startupstack.blog',
    'https://site.growthscript.blog',
    'https://site.worldbuzz.wiki',
    'https://site.trendnest.buzz',
    'https://site.buzzchronicle.forum',
    'https://site.wisdomtrack.study',
    'https://site.futurebytes.cyou',
    'https://site.storyforum.sbs',
    'https://site.exploreworld.surf',
    'https://site.creativeorbit.space',
    'https://site.digitalexpress.click',
    'https://site.modernjournal.living',
    'https://site.studybeacon.cfd',
    'https://site.visualstories.pics',
    'https://site.contentjunction.casa',
    'https://site.rankquest.cfd',
    'https://site.creativecasa.homes',
    'https://site.homejournal.rest',
    'https://site.restandread.cfd',
    'https://site.rankquest.sbs',
    'https://site.trendpilot.cyou',
    'https://site.growthvision.cfd',
    'https://site.startupgrowth.online',
    'https://site.nexorapress.courses',
    'https://site.primenarrative.site',
    'https://site.webbuzzdaily.cfd',
    'https://site.growthserp.store',
    'https://site.nextreach.quest',
    'https://site.growthscript.website',
    'https://site.startupgrowth.cyou',
    'https://site.dailysurf.cyou',
    'https://site.blogspace.cyou',
    'https://site.shopstories.sbs',
  ],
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
