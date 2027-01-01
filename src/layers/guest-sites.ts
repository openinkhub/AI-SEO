// The predefined guest-post sites: Layer 31 = International Guest Post 10, 32 = Guest Post 20, 33 = 40, 34 = 60. Only these are ever used by these Layers.
// Layer 31: 9 WordPress network sites (network article API) + openinkhub.io, which is published through its own direct call (Publish on openinkhub.io), not the network API.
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
// Guest Post 40 and 60 were built on the previous 10 and 20 lists and keep them exactly as they were.
const PREVIOUS_10: string[] = [
  'https://startupseo.blog', 'https://ranklaunch.blog', 'https://seedtosearch.blog', 'https://growthserp.blog', 'https://startupvision.blog',
  'https://signalloom.blog', 'https://beyondmetrics.blog', 'https://openinkhub.blog', 'https://primenarrative.blog', 'https://nexorapress.blog',
];
const PREVIOUS_20: string[] = [
  ...PREVIOUS_10,
  'https://nextreach.blog', 'https://startupstack.blog', 'https://growthscript.blog', 'https://blog.openinkhub.cloud', 'https://worldbuzz.wiki',
  'https://hitenneotia.online', 'https://crazyshots.co.in', 'https://worldbuzz.co.in', 'https://web.openinkhub.io', 'https://web.epanipuricart.com',
];
export const GUEST_SITES_40: string[] = [
  ...PREVIOUS_20,
  'https://app.startupseo.blog', 'https://app.ranklaunch.blog', 'https://app.seedtosearch.blog', 'https://app.growthserp.blog', 'https://app.startupvision.blog',
  'https://web.openinkhub.cloud', 'https://app.signalloom.blog', 'https://app.beyondmetrics.blog', 'https://app.openinkhub.blog', 'https://app.primenarrative.blog',
  'https://app.nexorapress.blog', 'https://app.nextreach.blog', 'https://app.startupstack.blog', 'https://app.growthscript.blog', 'https://app.worldbuzz.wiki',
  'https://app.crazyshots.co.in', 'https://app.hitenneotia.online', 'https://app.worldbuzz.co.in', 'https://app.openinkhub.io', 'https://app.epanipuricart.com',
];
export const GUEST_SITES_60: string[] = [
  ...GUEST_SITES_40,
  'https://site.crazyshots.co.in', 'https://site.hitenneotia.online', 'https://site.worldbuzz.co.in', 'https://site.openinkhub.io', 'https://site.epanipuricart.com',
  'https://site.startupseo.blog', 'https://site.ranklaunch.blog', 'https://site.seedtosearch.blog', 'https://site.growthserp.blog', 'https://site.startupvision.blog',
  'https://site.openinkhub.cloud', 'https://site.signalloom.blog', 'https://site.beyondmetrics.blog', 'https://site.openinkhub.blog', 'https://site.primenarrative.blog',
  'https://site.nexorapress.blog', 'https://site.nextreach.blog', 'https://site.startupstack.blog', 'https://site.growthscript.blog', 'https://site.worldbuzz.wiki',
];

// Layer 31 = International Guest Post 10, 32 = 20, 33 = 40, 34 = 60. Kept apart from the services so the network code can use it too.
export const GUEST_SITE_LISTS: Record<number, string[]> = { 31: GUEST_SITES, 32: GUEST_SITES_20, 33: GUEST_SITES_40, 34: GUEST_SITES_60 };
