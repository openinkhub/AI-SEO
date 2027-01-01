// What a customer can choose on first login. One service per account; the Layer rules follow from it.
//  - backlink services show only their own Layers (30 / 31-36 / 37-55), no research Layers
//  - SEO plans show Layers 1-29 (no Layers 30-60)
//  - GMB has no Layers yet
// Onboarding (mail + form): Business Profile and the SEO plans get the full form; Guest Post and 1000 Backlinks get a short one (Verified Author
// details, website pages and seed keywords: Guest Post 5/10/20/30/50 = 1/2/4/6/10 keyword + page pairs, International Guest Post 10 = 2, repeats allowed; Backlinks 1000/750/500/250 = 5/6/4/2 pairs, NO repeats); GMB has none.
// The customer submits the form, or the admin completes the same fields in the dashboard; once everything is complete the month cycle starts
// (services without a form start at once).
export interface ServicePlan {
  id: string; label: string; price: number; group: 'backlinks' | 'seo' | 'gmb';
  // null = no onboarding form (done through the admin panel); 'light' = Verified Author details + 6 website pages + seed keywords; 'full' = the whole Company Profile.
  onboardingMode: 'full' | 'light' | null; onboarding: boolean;
  // Short form only: how many website pages and how many seed keywords the customer gives (Guest Post: repeats allowed; 1000 Backlinks: every keyword and every page different).
  slots?: number;
  backlinkPlan: 'business_profile' | 'guest_post' | 'backlinks_250' | 'backlinks_500' | 'backlinks_750' | 'backlinks_1000' | null; guestPostLayer: number | null; blurb: string;
}

export const SERVICE_PLANS: ServicePlan[] = [
  { id: 'business_profile', label: 'Business Profile Link', price: 999, group: 'backlinks', onboardingMode: 'full', onboarding: true, backlinkPlan: 'business_profile', guestPostLayer: null, blurb: 'Your business profile link placed on our network sites (Layer 30).' },
  { id: 'guest_post_10', label: 'Guest Post 10', price: 1499, group: 'backlinks', onboardingMode: 'light', onboarding: true, slots: 2, backlinkPlan: 'guest_post', guestPostLayer: 31, blurb: 'One guest post on each of 10 sites (Layer 31).' },
  { id: 'guest_post_20', label: 'Guest Post 20', price: 1999, group: 'backlinks', onboardingMode: 'light', onboarding: true, slots: 4, backlinkPlan: 'guest_post', guestPostLayer: 32, blurb: 'One guest post on each of 20 sites (Layer 32).' },
  { id: 'guest_post_40', label: 'Guest Post 30', price: 2499, group: 'backlinks', onboardingMode: 'light', onboarding: true, slots: 6, backlinkPlan: 'guest_post', guestPostLayer: 33, blurb: 'One guest post on each of 30 sites (Layer 33).' },
  { id: 'guest_post_50', label: 'Guest Post 50', price: 2999, group: 'backlinks', onboardingMode: 'light', onboarding: true, slots: 10, backlinkPlan: 'guest_post', guestPostLayer: 34, blurb: 'One guest post on each of 50 sites (Layer 34).' },
  { id: 'guest_post_5', label: 'Guest Post 5', price: 299, group: 'backlinks', onboardingMode: 'light', onboarding: true, slots: 1, backlinkPlan: 'guest_post', guestPostLayer: 35, blurb: 'One guest post on each of 5 sites (Layer 35).' },
  { id: 'guest_post_intl_10', label: 'International Guest Post 10', price: 1999, group: 'backlinks', onboardingMode: 'light', onboarding: true, slots: 2, backlinkPlan: 'guest_post', guestPostLayer: 36, blurb: 'One guest post on each of 10 international sites: 9 Openink network sites and openinkhub.io (Layer 36).' },
  { id: 'backlinks_1000', label: 'Backlinks 1000', price: 4999, group: 'backlinks', onboardingMode: 'light', onboarding: true, slots: 5, backlinkPlan: 'backlinks_1000', guestPostLayer: null, blurb: '1000 backlinks in 5 tiers over the month (Layers 37\u201342): 5 keywords and 5 website pages, 1000 blogs on 200 sites.' },
  { id: 'backlinks_750', label: 'Backlinks 750', price: 4499, group: 'backlinks', onboardingMode: 'light', onboarding: true, slots: 6, backlinkPlan: 'backlinks_750', guestPostLayer: null, blurb: '750 backlinks in 4 tiers over the month (Layers 43\u201347): 6 keywords and 6 website pages, 750 blogs on 185 sites.' },
  { id: 'backlinks_500', label: 'Backlinks 500', price: 3499, group: 'backlinks', onboardingMode: 'light', onboarding: true, slots: 4, backlinkPlan: 'backlinks_500', guestPostLayer: null, blurb: '500 backlinks in 3 tiers over the month (Layers 48\u201351): 4 keywords and 4 website pages, 500 blogs on 125 sites.' },
  { id: 'backlinks_250', label: 'Backlinks 250', price: 2499, group: 'backlinks', onboardingMode: 'light', onboarding: true, slots: 2, backlinkPlan: 'backlinks_250', guestPostLayer: null, blurb: '250 backlinks in 3 tiers over the month (Layers 52\u201355): 2 keywords and 2 website pages, 250 blogs on 125 sites.' },
  { id: 'seo_basic', label: 'SEO Basic Plan', price: 9999, group: 'seo', onboardingMode: 'full', onboarding: true, backlinkPlan: null, guestPostLayer: null, blurb: 'AI search research, keyword selection, content mapping and publishing (Layers 1\u201329).' },
  { id: 'seo_standard', label: 'SEO Standard Plan', price: 14999, group: 'seo', onboardingMode: 'full', onboarding: true, backlinkPlan: null, guestPostLayer: null, blurb: 'Everything in Basic, at Standard level (Layers 1\u201329).' },
  { id: 'seo_premium', label: 'SEO Premium Plan', price: 19999, group: 'seo', onboardingMode: 'full', onboarding: true, backlinkPlan: null, guestPostLayer: null, blurb: 'Everything in Standard, at Premium level (Layers 1\u201329).' },
  { id: 'gmb', label: 'GMB Profile', price: 999, group: 'gmb', onboardingMode: null, onboarding: false, backlinkPlan: null, guestPostLayer: null, blurb: 'Google Business Profile setup by our team.' },
];

// guest_post_60 was renamed guest_post_50 (Guest Post 50, 2027-01-01): customers who still carry the old id keep working.
const PLAN_ALIAS: Record<string, string> = { guest_post_60: 'guest_post_50' };
export const planById = (id: string | null | undefined) => { const k = id ? PLAN_ALIAS[id] || id : id; return SERVICE_PLANS.find((p) => p.id === k) || null; };
// The plan that decides a customer's onboarding form: the service chosen at sign-up, or - for a customer the admin set up (no service chosen) - the Guest Post / Backlinks plan
// the admin picked. An SEO or GMB service with a backlink add-on keeps its own form.
export type PlanHolder = { servicePlan?: string | null; extraServices?: string[] | null; backlinkPlan?: string | null; guestPostLayer?: number | null };
export const onboardingPlanOf = (c: PlanHolder): ServicePlan | null => {
  if (c.servicePlan) return planById(c.servicePlan);
  if (!c.backlinkPlan || c.backlinkPlan === 'business_profile') return null;
  return SERVICE_PLANS.find((p) => p.backlinkPlan === c.backlinkPlan && p.guestPostLayer === (c.backlinkPlan === 'guest_post' ? c.guestPostLayer ?? null : null)) || null;
};
// The Tagline belongs to the Business Profile only: asked (and sent to the network) for Business Profile customers, and for older customers with no service chosen;
// SEO plans, Guest Post and Backlinks do not need it (a customer whose Backlinks plan was set to Business Profile by the admin still gets it).
export const needsTagline = (c: PlanHolder): boolean => {
  if (c.backlinkPlan === 'business_profile') return true;
  if (servicesOf(c).some((s) => s.backlinkPlan === 'business_profile')) return true;
  const p = onboardingPlanOf(c);
  return p ? false : !c.backlinkPlan;
};
export const isSeoPlan = (id: string | null | undefined) => !!id && id.startsWith('seo_');

// ---- Several services per customer -------------------------------------------------------------------------------------------------------
// Every service the customer holds: the main one first (servicePlan; for a customer the admin set up, the Backlinks plan chosen), then extraServices.
export const servicesOf = (c: PlanHolder): ServicePlan[] => {
  const out: ServicePlan[] = [];
  const add = (p: ServicePlan | null) => { if (p && !out.includes(p)) out.push(p); };
  add(onboardingPlanOf(c));
  for (const id of c.extraServices ?? []) add(planById(id));
  return out;
};
// Checks a chosen list: known ids, no repeats, one SEO plan, one Backlinks 250/500/750/1000 plan (Guest Post plans and Business Profile can be combined freely).
export const checkServices = (ids: unknown[]): { list: ServicePlan[]; error: string | null } => {
  const list: ServicePlan[] = [];
  for (const raw of ids) {
    const p = planById(String(raw ?? ''));
    if (!p) return { list: [], error: 'Choose only services from the list.' };
    if (!list.includes(p)) list.push(p);
  }
  if (list.filter((p) => p.group === 'seo').length > 1) return { list: [], error: 'Choose only one SEO plan.' };
  if (list.filter((p) => p.backlinkPlan?.startsWith('backlinks_')).length > 1) return { list: [], error: 'Choose only one Backlinks plan (250 / 500 / 750 / 1000).' };
  return { list, error: null };
};
// The single-plan columns (backlinkPlan / guestPostLayer) mirror the customer's Backlinks plan when there is one (so the Backlinks 1000/750/500/250 code finds it),
// else the first Backlinks-group service; the Layers themselves always come from the whole list.
export const mirrorOf = (list: ServicePlan[]): { backlinkPlan: ServicePlan['backlinkPlan']; guestPostLayer: number | null } => {
  const p = list.find((x) => x.backlinkPlan?.startsWith('backlinks_')) || list.find((x) => x.backlinkPlan);
  return { backlinkPlan: p?.backlinkPlan ?? null, guestPostLayer: p?.guestPostLayer ?? null };
};
// The Backlinks 1000/750/500/250 plan the customer holds (plan id such as backlinks_500), or null.
export const backlinksPlanOf = (c: PlanHolder): string | null => {
  if (c.backlinkPlan?.startsWith('backlinks_')) return c.backlinkPlan;
  return servicesOf(c).find((p) => p.backlinkPlan?.startsWith('backlinks_'))?.backlinkPlan ?? null;
};
// Guest Post Layers the customer holds (31-36).
export const guestLayersOf = (c: PlanHolder): number[] => {
  const out = new Set<number>();
  if (c.backlinkPlan === 'guest_post' && c.guestPostLayer) out.add(Number(c.guestPostLayer));
  for (const p of servicesOf(c)) if (p.backlinkPlan === 'guest_post' && p.guestPostLayer) out.add(p.guestPostLayer);
  return [...out].sort((a, b) => a - b);
};
// The onboarding form: 'full' as soon as one service needs the whole Company Profile, else the short form; null = no form (GMB only).
export const formModeOf = (c: PlanHolder): 'full' | 'light' | null => {
  const s = servicesOf(c).filter((p) => p.onboardingMode);
  if (!s.length) return null;
  return s.some((p) => p.onboardingMode === 'full') ? 'full' : 'light';
};
export const slotsOf = (c: PlanHolder): number => Math.max(0, ...servicesOf(c).map((p) => p.slots ?? 0)) || 6;
export const guestNeeded = (c: PlanHolder): boolean => servicesOf(c).some((p) => p.backlinkPlan === 'guest_post' || !!p.backlinkPlan?.startsWith('backlinks_'));
export const uniqueNeeded = (c: PlanHolder): boolean => servicesOf(c).some((p) => !!p.backlinkPlan?.startsWith('backlinks_'));
// What one month's bill adds up to: all services. Backlinks-group services are one-time, so when the customer also holds a monthly service
// (SEO, GMB) they are billed in the first month only; a customer with only one-time services is billed the full sum (as before).
export const billOf = (c: PlanHolder, firstMonth: boolean): number => {
  const all = servicesOf(c);
  const monthly = all.some((p) => p.group !== 'backlinks');
  return all.filter((p) => p.group !== 'backlinks' || firstMonth || !monthly).reduce((s, p) => s + p.price, 0);
};
export const servicesLabel = (c: PlanHolder): string | null => { const s = servicesOf(c); return s.length ? s.map((p) => p.label).join(' + ') : null; };

// Guest Post and 1000 Backlinks publish as the customer's Verified Author through the Openink network, so both need the business classification and location.
export const needsBusinessDetails = (id: string | null | undefined): boolean => { const b = planById(id)?.backlinkPlan; return b === 'guest_post' || !!b?.startsWith('backlinks_'); };
// Backlinks 1000 / 750 / 500 / 250: the seed keywords and the website pages must all be different (one chain per keyword + page pair).
export const needsUniquePairs = (id: string | null | undefined): boolean => !!planById(id)?.backlinkPlan?.startsWith('backlinks_');
