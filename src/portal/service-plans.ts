// What a customer can choose on first login. One service per account; the Layer rules follow from it.
//  - backlink services show only their own Layers (30 / 31-34 / 35-59), no research Layers
//  - SEO plans show Layers 1-29 (no Layers 30-59)
//  - GMB has no Layers yet
// Onboarding (mail + form): Business Profile and the SEO plans get the full form; Guest Post and 1000 Backlinks get a short one (Verified Author
// details, website pages and seed keywords: Guest Post 10/20/40/60 = 2/4/8/12 keyword + page pairs, repeats allowed; 1000 Backlinks = 6 pairs, NO repeats); GMB has none.
// The customer submits the form, or the admin completes the same fields in the dashboard; once everything is complete the month cycle starts
// (services without a form start at once).
export interface ServicePlan {
  id: string; label: string; price: number; group: 'backlinks' | 'seo' | 'gmb';
  // null = no onboarding form (done through the admin panel); 'light' = Verified Author details + 6 website pages + seed keywords; 'full' = the whole Company Profile.
  onboardingMode: 'full' | 'light' | null; onboarding: boolean;
  // Short form only: how many website pages and how many seed keywords the customer gives (Guest Post: repeats allowed; 1000 Backlinks: every keyword and every page different).
  slots?: number;
  backlinkPlan: 'business_profile' | 'guest_post' | 'backlinks_500' | 'backlinks_1000' | null; guestPostLayer: number | null; blurb: string;
}

export const SERVICE_PLANS: ServicePlan[] = [
  { id: 'business_profile', label: 'Business Profile Link', price: 999, group: 'backlinks', onboardingMode: 'full', onboarding: true, backlinkPlan: 'business_profile', guestPostLayer: null, blurb: 'Your business profile link placed on our network sites (Layer 30).' },
  { id: 'guest_post_10', label: 'International Guest Post 10', price: 1499, group: 'backlinks', onboardingMode: 'light', onboarding: true, slots: 2, backlinkPlan: 'guest_post', guestPostLayer: 31, blurb: 'One guest post on each of 10 international sites: 9 Openink network sites and openinkhub.io (Layer 31).' },
  { id: 'guest_post_5', label: 'Guest Post 5', price: 299, group: 'backlinks', onboardingMode: 'light', onboarding: true, slots: 1, backlinkPlan: 'guest_post', guestPostLayer: 31, blurb: 'One guest post on each of 5 sites (runs on Layer 31).' },
  { id: 'guest_post_20', label: 'Guest Post 20', price: 1999, group: 'backlinks', onboardingMode: 'light', onboarding: true, slots: 4, backlinkPlan: 'guest_post', guestPostLayer: 32, blurb: 'One guest post on each of 20 sites (Layer 32).' },
  { id: 'guest_post_40', label: 'Guest Post 30', price: 2499, group: 'backlinks', onboardingMode: 'light', onboarding: true, slots: 6, backlinkPlan: 'guest_post', guestPostLayer: 33, blurb: 'One guest post on each of 30 sites (Layer 33).' },
  { id: 'guest_post_60', label: 'Guest Post 60', price: 2999, group: 'backlinks', onboardingMode: 'light', onboarding: true, slots: 12, backlinkPlan: 'guest_post', guestPostLayer: 34, blurb: 'One guest post on each of 60 sites (Layer 34).' },
  { id: 'backlinks_500', label: 'Backlinks 500', price: 2999, group: 'backlinks', onboardingMode: 'light', onboarding: true, slots: 3, backlinkPlan: 'backlinks_500', guestPostLayer: null, blurb: '500 backlinks in 4 tiers over the month (Layers 35\u201347): 3 keywords and 3 website pages, 3 blogs on every site, 5 master blogs on your website.' },
  { id: 'backlinks_1000', label: 'Backlinks 1000', price: 4999, group: 'backlinks', onboardingMode: 'light', onboarding: true, slots: 6, backlinkPlan: 'backlinks_1000', guestPostLayer: null, blurb: '1000 backlinks in 4 tiers over the month (Layers 35\u201359): 990 tier blogs on 165 sites and 10 master blogs on your website.' },
  { id: 'seo_basic', label: 'SEO Basic Plan', price: 9999, group: 'seo', onboardingMode: 'full', onboarding: true, backlinkPlan: null, guestPostLayer: null, blurb: 'AI search research, keyword selection, content mapping and publishing (Layers 1\u201329).' },
  { id: 'seo_standard', label: 'SEO Standard Plan', price: 14999, group: 'seo', onboardingMode: 'full', onboarding: true, backlinkPlan: null, guestPostLayer: null, blurb: 'Everything in Basic, at Standard level (Layers 1\u201329).' },
  { id: 'seo_premium', label: 'SEO Premium Plan', price: 19999, group: 'seo', onboardingMode: 'full', onboarding: true, backlinkPlan: null, guestPostLayer: null, blurb: 'Everything in Standard, at Premium level (Layers 1\u201329).' },
  { id: 'gmb', label: 'GMB Profile', price: 999, group: 'gmb', onboardingMode: null, onboarding: false, backlinkPlan: null, guestPostLayer: null, blurb: 'Google Business Profile setup by our team.' },
];

export const planById = (id: string | null | undefined) => SERVICE_PLANS.find((p) => p.id === id) || null;
// The plan that decides a customer's onboarding form: the service chosen at sign-up, or - for a customer the admin set up (no service chosen) - the Guest Post / Backlinks plan
// the admin picked. An SEO or GMB service with a backlink add-on keeps its own form.
export const onboardingPlanOf = (c: { servicePlan?: string | null; backlinkPlan?: string | null; guestPostLayer?: number | null }): ServicePlan | null => {
  if (c.servicePlan) return planById(c.servicePlan);
  if (!c.backlinkPlan || c.backlinkPlan === 'business_profile') return null;
  return SERVICE_PLANS.find((p) => p.backlinkPlan === c.backlinkPlan && p.guestPostLayer === (c.backlinkPlan === 'guest_post' ? c.guestPostLayer ?? null : null)) || null;
};
// The Tagline belongs to the Business Profile only: asked (and sent to the network) for Business Profile customers, and for older customers with no service chosen;
// SEO plans, Guest Post and Backlinks do not need it (a customer whose Backlinks plan was set to Business Profile by the admin still gets it).
export const needsTagline = (c: { servicePlan?: string | null; backlinkPlan?: string | null; guestPostLayer?: number | null }): boolean => {
  if (c.backlinkPlan === 'business_profile') return true;
  const p = onboardingPlanOf(c);
  return p ? p.backlinkPlan === 'business_profile' : !c.backlinkPlan;
};
export const isSeoPlan = (id: string | null | undefined) => !!id && id.startsWith('seo_');

// Guest Post and 1000 Backlinks publish as the customer's Verified Author through the Openink network, so both need the business classification and location.
export const needsBusinessDetails = (id: string | null | undefined): boolean => { const b = planById(id)?.backlinkPlan; return b === 'guest_post' || b === 'backlinks_500' || b === 'backlinks_1000'; };
// 1000 Backlinks: the 6 seed keywords and the 6 website pages must all be different (one chain per keyword + page pair).
export const needsUniquePairs = (id: string | null | undefined): boolean => { const b = planById(id)?.backlinkPlan; return b === 'backlinks_500' || b === 'backlinks_1000'; };
