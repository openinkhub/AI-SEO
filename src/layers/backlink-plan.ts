
import { B1000_VARIANTS, variantOfPlan } from './backlinks1000';

// Off Page SEO > Backlinks: which of Layers 30-55 a customer uses. The Admin chooses one plan per customer.
export const BACKLINK_PLANS = ['business_profile', 'guest_post', 'backlinks_250', 'backlinks_500', 'backlinks_750', 'backlinks_1000'] as const;
export type BacklinkPlan = (typeof BACKLINK_PLANS)[number];
export const GUEST_POST_LAYERS = [31, 32, 33, 34, 35, 36] as const;
export const BACKLINK_FIRST = 30;
export const BACKLINK_LAST = 55;

export const PLAN_LABEL: Record<BacklinkPlan, string> = {
  business_profile: 'Business Profile Backlink (Layer 30)',
  guest_post: 'Guest Post (one of Layers 31-36)',
  backlinks_250: '250 Backlinks (Layers 52-55)',
  backlinks_500: '500 Backlinks (Layers 48-51)',
  backlinks_750: '750 Backlinks (Layers 43-47)',
  backlinks_1000: '1000 Backlinks (Layers 37-42)',
};

export function isBacklinkLayer(layerNo: number): boolean { return layerNo >= BACKLINK_FIRST && layerNo <= BACKLINK_LAST; }

// Layers outside 30-55 are never affected. Inside, only the chosen plan's Layers are allowed (none when nothing is chosen).
// service = the plan chosen at sign-up (null for customers set up by the Admin): a backlink-only or GMB service hides the research Layers 1-29.
export function layerAllowed(plan: string | null | undefined, guestLayer: number | null | undefined, layerNo: number, service?: string | null): boolean {
  if (service && layerNo < BACKLINK_FIRST) return service.startsWith('seo_');
  if (!isBacklinkLayer(layerNo)) return true;
  if (plan === 'business_profile') return layerNo === 30;
  if (plan === 'guest_post') return !!guestLayer && layerNo === guestLayer;
  const v = variantOfPlan(plan);
  return !!v && layerNo >= v.firstLayer && layerNo <= v.lastLayer;
}
export const BACKLINK_VARIANT_IDS: string[] = B1000_VARIANTS.map((v) => v.id);
