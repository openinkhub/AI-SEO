// Mandatory Company Profile fields (decided 2026-11-28 from "Openink Author and Business Profile API Fields v3", sheet 3
// Business Profile: every row marked Required). Mirrors validate() in public/profile-fields.js - change both together.
export const MANDATORY_KEYS = [
  'legal_name', 'brand_name', 'entity_type', 'industry', 'business_domain', 'sector', 'primary_business_category',
  'secondary_business_categories', 'business_model', 'service_area', 'areas_served', 'country', 'state', 'town',
  'business_about', 'tagline', 'seed_keywords', 'products_services', 'product_short_description', 'content_responsibility',
  'logo_url', 'brand_usps', 'mission_statement', 'brand_slogan', 'company_profile', 'domain', 'public_email', 'phone',
  'address_line_1', 'ownership', 'founded_year', 'team_size',
];
const SOCIAL_KEYS = ['linkedin', 'facebook', 'instagram', 'twitter', 'threads', 'pinterest', 'tumblr', 'youtube'];
const UNREGISTERED_TYPES = ['Sole Proprietorship', 'Individual / Freelancer', 'Other'];
const MAXLEN: Record<string, number> = { legal_name: 200, brand_name: 120, tagline: 120, brand_slogan: 100, mission_statement: 500, product_short_description: 300, company_profile: 3000, business_about: 1500 };
const LABEL = (k: string) => k.replace(/_/g, ' ');
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Profile = Record<string, unknown>;
const val = (p: Profile, k: string): string | string[] => {
  const v = p[k];
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  if (typeof v === 'string' && /\n/.test(v) && ['secondary_business_categories', 'areas_served', 'seed_keywords', 'products_services', 'brand_usps', 'ownership'].includes(k)) {
    return v.split('\n').map((x) => x.trim()).filter(Boolean);
  }
  return v == null ? '' : String(v).trim();
};
const isEmpty = (v: string | string[]) => (Array.isArray(v) ? v.length === 0 : v === '');

// partial = true: check only keys present in `profile` (a section/chunk save); false: the whole profile (final submit).
export function validateProfile(profile: Profile, partial: boolean): string[] {
  const out: string[] = [];
  const bad = (k: string, msg: string) => out.push(`${LABEL(k)} ${msg}`);
  for (const k of MANDATORY_KEYS) {
    if (partial && !(k in profile)) continue;
    const v = val(profile, k);
    if (isEmpty(v)) { bad(k, 'is required'); continue; }
    const t = Array.isArray(v) ? '' : v;
    if (MAXLEN[k] && t.length > MAXLEN[k]) bad(k, `is too long (max ${MAXLEN[k]} characters)`);
    else if (k === 'business_about' && (t.length < 50 || t.length > 1500)) bad(k, 'must be 50-1,500 characters');
    else if (k === 'founded_year' && !(/^\d{4}$/.test(t) && +t >= 1800 && +t <= new Date().getFullYear())) bad(k, 'must be a 4-digit year, not in the future');
    else if (k === 'public_email' && !EMAIL_RE.test(t)) bad(k, 'must be a valid email');
    else if (k === 'phone' && !/^\+[0-9][0-9\s\-()]{6,18}$/.test(t)) bad(k, 'must include the country code, e.g. +91 98765 43210');
    else if (k === 'domain' && !/^(https?:\/\/)?[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(\/\S*)?$/i.test(t)) bad(k, 'must be a website address');
    else if (k === 'logo_url' && !/^https:\/\/\S+$/i.test(t)) bad(k, 'must be an https link');
    else if (k === 'content_responsibility' && t !== 'yes') bad(k, 'must be confirmed');
    else if (k === 'seed_keywords' && Array.isArray(v) && v.length > 10) bad(k, 'allows 1-10 keywords');
  }
  const filled = (k: string) => !isEmpty(val(profile, k));
  if (!partial) {
    if (!SOCIAL_KEYS.some(filled)) bad('linkedin', 'needs at least one social profile link');
    const et = String(val(profile, 'entity_type'));
    if (et && !UNREGISTERED_TYPES.includes(et) && !['gst', 'cin', 'udyam'].some(filled)) bad('gst', 'needs a GST, CIN or Udyam number for a registered business');
  }
  for (const k of ['gst', 'cin', 'udyam']) {
    if (partial && !(k in profile)) continue;
    const v = String(val(profile, k)).toUpperCase();
    if (!v) continue;
    if (k === 'gst' && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(v)) bad(k, 'must be a valid 15-character GSTIN');
    if (k === 'cin' && !/^[A-Z]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/.test(v)) bad(k, 'must be a valid 21-character CIN');
    if (k === 'udyam' && !/^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/.test(v)) bad(k, 'must look like UDYAM-XX-00-0000000');
  }
  return out;
}
