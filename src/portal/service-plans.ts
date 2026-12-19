// What a customer can choose on first login. One service per account; the Layer rules follow from it.
//  - backlink services show only their own Layers (30 / 31-34 / 35-59), no research Layers
//  - SEO plans show Layers 1-29 (no Layers 30-59)
//  - GMB has no Layers yet
// Onboarding (mail + form) is only for Business Profile and the SEO plans; the month cycle starts when it is submitted
// (other services start at once).
export interface ServicePlan {
  id: string; label: string; price: number; group: 'backlinks' | 'seo' | 'gmb'; onboarding: boolean;
  backlinkPlan: 'business_profile' | 'guest_post' | 'backlinks_1000' | null; guestPostLayer: number | null; blurb: string;
}

export const SERVICE_PLANS: ServicePlan[] = [
  { id: 'business_profile', label: 'Business Profile Link', price: 999, group: 'backlinks', onboarding: true, backlinkPlan: 'business_profile', guestPostLayer: null, blurb: 'Your business profile link placed on our network sites (Layer 30).' },
  { id: 'guest_post_10', label: 'Guest Post 10', price: 1499, group: 'backlinks', onboarding: false, backlinkPlan: 'guest_post', guestPostLayer: 31, blurb: 'One guest post on each of 10 sites (Layer 31).' },
  { id: 'guest_post_20', label: 'Guest Post 20', price: 1999, group: 'backlinks', onboarding: false, backlinkPlan: 'guest_post', guestPostLayer: 32, blurb: 'One guest post on each of 20 sites (Layer 32).' },
  { id: 'guest_post_40', label: 'Guest Post 40', price: 2499, group: 'backlinks', onboarding: false, backlinkPlan: 'guest_post', guestPostLayer: 33, blurb: 'One guest post on each of 40 sites (Layer 33).' },
  { id: 'guest_post_60', label: 'Guest Post 60', price: 2999, group: 'backlinks', onboarding: false, backlinkPlan: 'guest_post', guestPostLayer: 34, blurb: 'One guest post on each of 60 sites (Layer 34).' },
  { id: 'backlinks_1000', label: 'Backlinks 1000', price: 4999, group: 'backlinks', onboarding: false, backlinkPlan: 'backlinks_1000', guestPostLayer: null, blurb: '1000 backlinks delivered over the month (Layers 35\u201359).' },
  { id: 'seo_basic', label: 'SEO Basic Plan', price: 9999, group: 'seo', onboarding: true, backlinkPlan: null, guestPostLayer: null, blurb: 'AI search research, keyword selection, content mapping and publishing (Layers 1\u201329).' },
  { id: 'seo_standard', label: 'SEO Standard Plan', price: 14999, group: 'seo', onboarding: true, backlinkPlan: null, guestPostLayer: null, blurb: 'Everything in Basic, at Standard level (Layers 1\u201329).' },
  { id: 'seo_premium', label: 'SEO Premium Plan', price: 19999, group: 'seo', onboarding: true, backlinkPlan: null, guestPostLayer: null, blurb: 'Everything in Standard, at Premium level (Layers 1\u201329).' },
  { id: 'gmb', label: 'GMB Profile', price: 999, group: 'gmb', onboarding: false, backlinkPlan: null, guestPostLayer: null, blurb: 'Google Business Profile setup by our team.' },
];

export const planById = (id: string | null | undefined) => SERVICE_PLANS.find((p) => p.id === id) || null;
export const isSeoPlan = (id: string | null | undefined) => !!id && id.startsWith('seo_');
