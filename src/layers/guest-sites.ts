// The predefined guest-post sites: Layer 31 = Guest Post 10, 32 = Guest Post 20, 33 = Guest Post 30, 34 = Guest Post 50, 35 = Guest Post 5, 36 = International Guest Post 10. Only these are ever used by these Layers.
// GUEST_SITES (Layer 36, International Guest Post 10): 9 WordPress network sites (network article API) + openinkhub.io, which is published through its own direct call (Publish on openinkhub.io), not the network API.
export const GUEST_SITES: string[] = [
  'https://openinkhub.blog', 'https://openinkhub.eu.com', 'https://openinkhub.ae.org', 'https://openinkhub.asia', 'https://openinkhub.us',
  'https://openinkhub.uk', 'https://openinkhub.wiki', 'https://openinkhub.com', 'https://openinkhub.io', 'https://openinkhub.cloud',
];
export const GUEST_SITES_20: string[] = [
  'https://startupseo.blog', 'https://ranklaunch.blog', 'https://seedtosearch.blog', 'https://growthserp.blog', 'https://startupvision.blog',
  'https://signalloom.blog', 'https://beyondmetrics.blog', 'https://primenarrative.blog', 'https://nexorapress.blog', 'https://nextreach.blog',
  'https://startupstack.blog', 'https://growthscript.blog', 'https://epanipuricart.com', 'https://worldbuzz.wiki', 'https://hitenneotia.online',
  'https://openinkhub.in', 'https://wealthwireweekly.com', 'https://doorstepdaily.org', 'https://crazyshots.co.in', 'https://worldbuzz.co.in',
];
// The lists before 2027-01-01.
const PREVIOUS_10: string[] = [
  'https://startupseo.blog', 'https://ranklaunch.blog', 'https://seedtosearch.blog', 'https://growthserp.blog', 'https://startupvision.blog',
  'https://signalloom.blog', 'https://beyondmetrics.blog', 'https://openinkhub.blog', 'https://primenarrative.blog', 'https://nexorapress.blog',
];
const PREVIOUS_20: string[] = [
  ...PREVIOUS_10,
  'https://nextreach.blog', 'https://startupstack.blog', 'https://growthscript.blog', 'https://blog.openinkhub.cloud', 'https://worldbuzz.wiki',
  'https://hitenneotia.online', 'https://crazyshots.co.in', 'https://worldbuzz.co.in', 'https://web.openinkhub.io', 'https://web.epanipuricart.com',
];
const PREVIOUS_40: string[] = [
  ...PREVIOUS_20,
  'https://app.startupseo.blog', 'https://app.ranklaunch.blog', 'https://app.seedtosearch.blog', 'https://app.growthserp.blog', 'https://app.startupvision.blog',
  'https://web.openinkhub.cloud', 'https://app.signalloom.blog', 'https://app.beyondmetrics.blog', 'https://app.openinkhub.blog', 'https://app.primenarrative.blog',
  'https://app.nexorapress.blog', 'https://app.nextreach.blog', 'https://app.startupstack.blog', 'https://app.growthscript.blog', 'https://app.worldbuzz.wiki',
  'https://app.crazyshots.co.in', 'https://app.hitenneotia.online', 'https://app.worldbuzz.co.in', 'https://app.openinkhub.io', 'https://app.epanipuricart.com',
];
// Guest Post 10 (Layer 31, 1499) = the list Guest Post 10 had before the International plan, so the customers who already have it keep their sites and published addresses.
export const GUEST_SITES_10: string[] = PREVIOUS_10;
// Guest Post 5 (plan guest_post_5, 299): Layer 35.
export const GUEST_SITES_5: string[] = [
  'https://blog.epanipuricart.com', 'https://web.openinkhub.io', 'https://blog.openinkhub.cloud', 'https://web.openinkhub.cloud', 'https://web.epanipuricart.com',
];
// Layer 33 is now Guest Post 30 (the former Guest Post 40 plan, same price).
export const GUEST_SITES_30: string[] = [
  'https://trendnest.buzz', 'https://buzzchronicle.forum', 'https://wisdomtrack.study', 'https://futurebytes.cyou', 'https://storyforum.sbs',
  'https://exploreworld.surf', 'https://creativeorbit.cc', 'https://digitalexpress.click', 'https://modernjournal.living', 'https://studybeacon.cfd',
  'https://visualstories.pics', 'https://contentjunction.casa', 'https://rankquest.cfd', 'https://creativecasa.homes', 'https://homejournal.rest',
  'https://restandread.cfd', 'https://rankquest.sbs', 'https://trendpilot.cyou', 'https://growthvision.cfd', 'https://startupgrowth.online',
  'https://nexorapress.courses', 'https://primenarrative.site', 'https://webbuzzdaily.cfd', 'https://growthserp.store', 'https://nextreach.quest',
  'https://growthscript.website', 'https://startupgrowth.cyou', 'https://dailysurf.cyou', 'https://blogspace.cyou', 'https://shopstories.sbs',
];
// Customers who existed before 2027-01-01 keep the lists their plan had (their published addresses stay), see Layer31Service.ensure.
export const LEGACY_GUEST_LISTS: Record<number, string[]> = { 31: PREVIOUS_10, 32: PREVIOUS_20, 33: PREVIOUS_40 };
// Guest Post 50 (Layer 34) = every site of Guest Post 20 and 30: 20 + 30 = 50.
export const GUEST_SITES_50: string[] = [...GUEST_SITES_20, ...GUEST_SITES_30];

// Layer 31 = Guest Post 10, 32 = 20, 33 = 30, 34 = 50, 35 = 5, 36 = International 10. Kept apart from the services so the network code can use it too.
export const GUEST_SITE_LISTS: Record<number, string[]> = { 31: GUEST_SITES_10, 32: GUEST_SITES_20, 33: GUEST_SITES_30, 34: GUEST_SITES_50, 35: GUEST_SITES_5, 36: GUEST_SITES };
