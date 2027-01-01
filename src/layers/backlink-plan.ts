
import { B1000_VARIANTS, variantOfPlan } from './backlinks1000';
import { planById } from '../portal/service-plans';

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

// A customer can hold several services (plan = the Backlinks plan mirrored on the customer, service = the main service, more.services = the other services):
// the Layers of every service he holds are open. Layers 1-3 (profile, settings, pages) are common to every customer; Layers 4-29 belong to the SEO plans
// (a customer with no service chosen keeps them all); Layers 30-55 only when one of his services (or the Backlinks plan the admin set) includes them.
// Hiding a Layer from a customer's panel is a separate setting (hiddenLayers), not decided here.
export function layerAllowed(plan: string | null | undefined, guestLayer: number | null | undefined, layerNo: number, service?: string | null, more?: { services?: string[] | null }): boolean {
  if (layerNo <= 3) return true;
  const ids = [service, ...(more?.services ?? [])].filter(Boolean) as string[];
  const plans = ids.map((id) => planById(id)).filter((p): p is NonNullable<ReturnType<typeof planById>> => !!p);
  if (layerNo < BACKLINK_FIRST) return !ids.length || plans.some((p) => p.group === 'seo');
  if (!isBacklinkLayer(layerNo)) return true;
  const bl = new Set<string>();
  const gl = new Set<number>();
  if (plan) bl.add(plan);
  if (guestLayer) gl.add(Number(guestLayer));
  for (const p of plans) { if (p.backlinkPlan) bl.add(p.backlinkPlan); if (p.guestPostLayer) gl.add(p.guestPostLayer); }
  if (bl.has('business_profile') && layerNo === 30) return true;
  if (bl.has('guest_post') && gl.has(layerNo)) return true;
  for (const b of bl) { const v = variantOfPlan(b); if (v && layerNo >= v.firstLayer && layerNo <= v.lastLayer) return true; }
  return false;
}
export const BACKLINK_VARIANT_IDS: string[] = B1000_VARIANTS.map((v) => v.id);
