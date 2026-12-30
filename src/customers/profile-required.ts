import { repeated, normKeyword, normPage } from '../layers/backlinks1000';
// Mandatory Company Profile fields (decided 2026-11-28 from "Openink Author and Business Profile API Fields v3", sheet 3
// Business Profile: every row marked Required). Mirrors validate() in public/profile-fields.js - change both together.
export const MANDATORY_KEYS = [
  'legal_name', 'brand_name', 'entity_type', 'industry', 'business_domain', 'sector', 'primary_business_category',
  'secondary_business_categories', 'business_model', 'service_area', 'areas_served', 'country', 'state', 'town',
  'business_about', 'tagline', 'seed_keywords', 'products_services', 'product_short_description', 'content_responsibility',
  'logo_url', 'brand_usps', 'mission_statement', 'brand_slogan', 'company_profile', 'domain', 'public_email', 'phone',
  'address_line_1', 'ownership', 'founded_year', 'team_size', 'services_offered', 'competitors',
  // Required by the Openink network API (Business Profile): see API_REQUIRED_KEYS. The Verified Author details themselves are admin only: they come from the Primary Contact fields (contact_*, mandatory below) or are typed by the admin in Profile > Account > Openink Network.
  'registration_status',
  // Primary contact details that also become the Verified Author (the admin can still override them in the Openink Network panel).
  'contact_age_confirm', 'contact_bio', 'contact_qualification', 'contact_experience', 'contact_expertise', 'contact_linkedin_url', 'contact_photo_url',
  'founder_qa_1', 'founder_qa_2', 'founder_qa_3', 'founder_qa_4', 'founder_qa_5', 'founder_qa_6', 'founder_qa_7',
];
// Legal & Certifications: at least one of these must be filled (a value, or NA).
export const LEGAL_KEYS = [
  'registration_status', 'aadhaar', 'trademark', 'patent', 'copyright', 'design_patent', 'certifications',
  'licenses', 'gst', 'cin', 'udyam', 'iso', 'awards', 'govt_recognition',
];
// Any field can be answered "NA" (not applicable) - EXCEPT the fields the Openink network API requires (Business Profile and
// Verified Author calls): the sites refuse a missing or NA value. Same list as API_REQUIRED_KEYS in profile-fields.js.
export const API_REQUIRED_KEYS = [
  'legal_name', 'brand_name', 'registration_status', 'industry', 'business_domain', 'sector', 'primary_business_category',
  'secondary_business_categories', 'business_model', 'service_area', 'areas_served', 'country', 'state', 'town',
  'business_about', 'tagline', 'seed_keywords', 'products_services', 'product_short_description', 'content_responsibility',
  'logo_url', 'brand_usps', 'mission_statement', 'brand_slogan', 'company_profile', 'domain', 'public_email', 'phone',
  'address_line_1', 'ownership', 'founded_year', 'team_size',
  'contact_age_confirm', 'contact_bio', 'contact_qualification', 'contact_experience', 'contact_expertise', 'contact_linkedin_url', 'contact_photo_url',
  'founder_qa_1', 'founder_qa_2', 'founder_qa_3', 'founder_qa_4', 'founder_qa_5', 'founder_qa_6', 'founder_qa_7',
];
const NO_NA_KEYS = API_REQUIRED_KEYS;
export const isNA = (v: unknown): boolean => {
  if (Array.isArray(v)) return v.length === 1 && isNA(v[0]);
  return String(v == null ? '' : v).trim().toUpperCase() === 'NA';
};
const SOCIAL_KEYS = ['linkedin', 'facebook', 'instagram', 'twitter', 'threads', 'pinterest', 'tumblr', 'youtube'];
const UNREGISTERED_TYPES = ['Sole Proprietorship', 'Individual / Freelancer', 'Other'];
const MAXLEN: Record<string, number> = { legal_name: 200, brand_name: 120, primary_business_category: 120, tagline: 120, brand_slogan: 100, mission_statement: 500, product_short_description: 300, company_profile: 3000, business_about: 1500, ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((i) => [`founder_qa_${i}`, 700])) };
const LABEL = (k: string) => (k === 'content_responsibility' ? 'accuracy of business information' : k.replace(/_/g, ' '));
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Profile = Record<string, unknown>;

// Primary Contact / Verified Author details: a value that is given must have the right shape (the contact_* ones are also mandatory above).
// contact_* = filled by the customer (onboarding), author_* = filled by the admin (Openink Network panel).
// Mandatory; a personal (/in/) or a company (/company/) LinkedIn profile link is accepted (decided 2026-12-30).
const LINKEDIN_RE = /^(https?:\/\/)?([a-z]{2,3}\.)?linkedin\.com\/(in|company|pub)\/\S+/i; // https:// and www. are optional
// The Verified Author's own LinkedIn link keeps the original rule of the sites: a personal https://www.linkedin.com/in/... link only.
const AUTHOR_LINKEDIN_RE = /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/in\/\S+/i;
export const FORMAT_RULES: { keys: string[]; test: (t: string) => boolean; msg: string }[] = [
  { keys: ['author_mobile'], test: (t) => /^\d{10}$/.test(t), msg: 'must be 10 digits, no country code' },
  { keys: ['author_phone_country'], test: (t) => /^\(?\+?\d{1,4}\)?$/.test(t.trim()), msg: 'must look like +91' },
  { keys: ['author_age_confirm', 'contact_age_confirm'], test: (t) => t === 'adult', msg: 'must be confirmed as adult' },
  { keys: ['author_bio', 'contact_bio'], test: (t) => t.length >= 50 && t.length <= 1000, msg: 'must be 50-1,000 characters' },
  { keys: ['author_linkedin_url'], test: (t) => AUTHOR_LINKEDIN_RE.test(t), msg: 'must look like https://www.linkedin.com/in/...' },
  { keys: ['contact_linkedin_url'], test: (t) => LINKEDIN_RE.test(t), msg: 'must be a LinkedIn profile link, personal (linkedin.com/in/...) or company (linkedin.com/company/...)' },
  { keys: ['author_photo_url', 'contact_photo_url'], test: (t) => /^https:\/\/\S+$/i.test(t), msg: 'must be an https link to a JPG, PNG or WebP image' },
];
const val = (p: Profile, k: string): string | string[] => {
  const v = p[k];
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  if (typeof v === 'string' && /\n/.test(v) && ['secondary_business_categories', 'areas_served', 'seed_keywords', 'target_pages', 'products_services', 'brand_usps', 'ownership', 'author_expertise', 'contact_expertise'].includes(k)) {
    return v.split('\n').map((x) => x.trim()).filter(Boolean);
  }
  return v == null ? '' : String(v).trim();
};
const isEmpty = (v: string | string[]) => (Array.isArray(v) ? v.length === 0 : v === '');

// partial = true: check only keys present in `profile` (a section/chunk save); false: the whole profile (final submit).
export function validateProfile(profile: Profile, partial: boolean, tagline = true): string[] {
  const out: string[] = [];
  const bad = (k: string, msg: string) => out.push(`${LABEL(k)} ${msg}`);
  for (const k of MANDATORY_KEYS) {
    if (k === 'tagline' && !tagline) continue; // Business Profile only
    if (partial && !(k in profile)) continue;
    const v = val(profile, k);
    if (isEmpty(v)) { bad(k, 'is required'); continue; }
    if (isNA(v)) {
      if (NO_NA_KEYS.includes(k)) bad(k, 'cannot be NA - the Openink network needs a real value');
      continue; // NA = answered, not applicable
    }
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
  for (const r of FORMAT_RULES) for (const k of r.keys) {
    if (partial && !(k in profile)) continue;
    const v = val(profile, k);
    if (Array.isArray(v) || v === '' || isNA(v)) continue;
    if (!r.test(v)) bad(k, r.msg);
  }
  const filled = (k: string) => !isEmpty(val(profile, k));
  const real = (k: string) => filled(k) && !isNA(val(profile, k));
  if (!partial) {
    if (!SOCIAL_KEYS.some((k) => real(k) && /^https?:\/\/\S+$/i.test(String(val(profile, k))))) bad('linkedin', 'needs at least one real social profile link (https://..., not NA)');
    if (!LEGAL_KEYS.some(filled)) bad('registration_status', 'needs at least one Legal & Certifications field filled (or NA)');
    const et = String(val(profile, 'entity_type'));
    const reg = String(val(profile, 'registration_status'));
    // The explicit Registered / Not registered answer decides; without it the entity type does.
    const needsReg = reg ? reg === 'Registered' : !!et && !UNREGISTERED_TYPES.includes(et);
    if (needsReg && !['gst', 'cin', 'udyam'].some(real)) bad('gst', 'needs a real GST, CIN or Udyam number (not NA) for a registered business');
  }
  if (!(partial && !('registration_status' in profile))) {
    const r = String(val(profile, 'registration_status'));
    if (r !== '' && !isNA(r) && r !== 'Registered' && r !== 'Not registered') bad('registration_status', 'must be Registered or Not registered');
  }
  if (!(partial && !('aadhaar' in profile))) {
    const ad = String(val(profile, 'aadhaar'));
    if (ad && !isNA(ad) && !/^[2-9]\d{11}$/.test(ad.replace(/[\s-]/g, ''))) bad('aadhaar', 'must be a 12-digit Aadhaar number');
  }
  for (const k of ['gst', 'cin', 'udyam']) {
    if (partial && !(k in profile)) continue;
    const v = String(val(profile, k)).toUpperCase();
    if (!v || isNA(v)) continue;
    if (k === 'gst' && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(v)) bad(k, 'must be a valid 15-character GSTIN');
    if (k === 'cin' && !/^[A-Z]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/.test(v)) bad(k, 'must be a valid 21-character CIN');
    if (k === 'udyam' && !/^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/.test(v)) bad(k, 'must look like UDYAM-XX-00-0000000');
  }
  return out;
}

// Short onboarding (Guest Post / 1000 Backlinks): the Verified Author details (Primary Contact fields + brand name give all 13 author details),
// the website pages links point to and the seed keywords - as many of each as the plan says (`slots`); repeats are allowed except for 1000 Backlinks (`unique`).
// Mirrors LIGHT_KEYS / validateLight() in public/profile-fields.js.
export const LIGHT_KEYS = [
  'brand_name', 'contact_person', 'contact_designation', 'contact_whatsapp', 'contact_age_confirm', 'contact_bio', 'contact_qualification',
  'contact_experience', 'contact_expertise', 'contact_linkedin_url', 'contact_photo_url', 'content_responsibility', 'target_pages', 'seed_keywords',
];
// Guest Post plans also need the business classification and location (the Openink network refuses NA for these): same checks as the full form.
export const GUEST_EXTRA_KEYS = [
  'industry', 'business_domain', 'sector', 'primary_business_category', 'secondary_business_categories', 'business_model',
  'service_area', 'areas_served', 'country', 'state', 'town',
];
export const lightKeysFor = (guest: boolean): string[] => (guest ? [...LIGHT_KEYS, ...GUEST_EXTRA_KEYS] : LIGHT_KEYS);
const PAGE_URL_RE = /^https?:\/\/[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(\/\S*)?$/i;
export function validateLightProfile(profile: Profile, partial: boolean, slots = 6, guest = false, unique = false): string[] {
  const out: string[] = [];
  const bad = (k: string, msg: string) => out.push(`${LABEL(k)} ${msg}`);
  const n = (c: number, w: string) => `${c} ${w}${c === 1 ? '' : 's'}`;
  const keys = lightKeysFor(guest);
  for (const k of keys) {
    if (partial && !(k in profile)) continue;
    const v = val(profile, k);
    if (isEmpty(v)) { bad(k, 'is required'); continue; }
    if (isNA(v)) { bad(k, 'cannot be NA'); continue; }
    const t = Array.isArray(v) ? '' : v;
    if (MAXLEN[k] && t.length > MAXLEN[k]) bad(k, `is too long (max ${MAXLEN[k]} characters)`);
    else if (k === 'content_responsibility' && t !== 'yes') out.push('accuracy of business information must be confirmed (yes)');
    else if (k === 'secondary_business_categories' && Array.isArray(v) && v.length > 5) bad(k, 'allows up to 5 categories');
    else if (k === 'seed_keywords' && Array.isArray(v) && v.length !== slots) bad(k, `needs exactly ${n(slots, 'keyword')} (you gave ${v.length})`);
    else if (k === 'target_pages' && Array.isArray(v)) {
      if (v.length !== slots) bad(k, `needs exactly ${n(slots, 'page link')} (you gave ${v.length})`);
      else if (v.some((u) => !PAGE_URL_RE.test(u))) bad(k, 'must be full page links starting with https://');
    }
    if (unique && Array.isArray(v) && (k === 'seed_keywords' || k === 'target_pages')) {
      const rep = repeated(v, k === 'seed_keywords' ? normKeyword : normPage);
      if (rep.length) bad(k, `must all be different - no repeats allowed for 1000 Backlinks (repeated: ${rep.slice(0, 3).join(', ')})`);
    }
  }
  for (const r of FORMAT_RULES) for (const k of r.keys) {
    if (!keys.includes(k) || (partial && !(k in profile))) continue;
    const v = val(profile, k);
    if (Array.isArray(v) || v === '' || isNA(v)) continue;
    if (!r.test(v)) bad(k, r.msg);
  }
  return out;
}
