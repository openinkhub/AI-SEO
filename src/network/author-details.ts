import { FORMAT_RULES, isNA } from '../customers/profile-required';

// The 13 Verified Author details of the Openink network, matched to the Company Profile (NAP & Primary Contact + Business Identity).
// Admin only: the customer never sees a "Verified Author" section. Each detail comes from, in this order:
//   1. a value the admin typed in Profile > Account > Openink Network (profile key author_*), else
//   2. the matching field the customer filled in the onboarding form (contact_* / brand name), else
//   3. nothing yet: the admin fills it in before the account / Verified Author is created.
export type Profile = Record<string, unknown>;
export type AuthorKind = 'text' | 'long' | 'list' | 'age' | 'photo';
export interface AuthorFieldDef { key: string; label: string; kind: AuthorKind; required: boolean; from: string }

export const AUTHOR_FIELDS: AuthorFieldDef[] = [
  { key: 'author_full_name', label: 'Full name (legal name of the login owner)', kind: 'text', required: true, from: 'Contact Person Full Name' },
  { key: 'author_name', label: 'Display name (optional, defaults to the full name)', kind: 'text', required: false, from: 'Contact Person Full Name' },
  { key: 'author_mobile', label: 'Mobile / WhatsApp (10 digits, no country code)', kind: 'text', required: true, from: 'Contact Person Mobile / WhatsApp' },
  { key: 'author_phone_country', label: 'Country code (e.g. +91)', kind: 'text', required: false, from: 'Contact Person Mobile / WhatsApp' },
  { key: 'author_age_confirm', label: 'Age confirmation', kind: 'age', required: true, from: 'Contact Person Age Confirmation' },
  { key: 'author_bio', label: 'Bio (50-1,000 characters)', kind: 'long', required: true, from: 'Contact Person Bio' },
  { key: 'author_job_title', label: 'Job title', kind: 'text', required: true, from: 'Contact Person Designation' },
  { key: 'author_qualification', label: 'Qualification', kind: 'text', required: true, from: 'Contact Person Qualification' },
  { key: 'author_experience', label: 'Experience (e.g. 8 years in B2B marketing)', kind: 'text', required: true, from: 'Contact Person Experience' },
  { key: 'author_expertise', label: 'Expertise / topics (one per line)', kind: 'list', required: true, from: 'Contact Person Expertise' },
  { key: 'author_company', label: 'Works at (company name)', kind: 'text', required: true, from: 'Brand Name' },
  { key: 'author_linkedin_url', label: 'LinkedIn profile (personal /in/... or company /company/... link)', kind: 'text', required: true, from: 'Contact Person LinkedIn Profile' },
  { key: 'author_photo_url', label: 'Photo (https link to a JPG, PNG or WebP)', kind: 'photo', required: true, from: 'Contact Person Photo' },
];

const str = (v: unknown): string => (v == null ? '' : String(v).trim());
const items = (v: unknown): string[] => {
  const a = Array.isArray(v) ? v : typeof v === 'string' ? v.split('\n') : [];
  const out = a.map((x) => String(x).trim()).filter(Boolean);
  return out.length === 1 && isNA(out[0]) ? [] : out;
};
// A value counts when it is not empty and not "NA".
const given = (v: unknown): string => { const s = Array.isArray(v) ? items(v).join(', ') : str(v); return isNA(s) ? '' : s; };

// "9876543210", "+91 98765 43210", "919876543210", "09876543210" -> { mobile: 10 digits, country: '+91' or '' when unknown }.
export function splitMobile(raw: unknown): { mobile: string; country: string } {
  const digits = str(raw).replace(/\D/g, '');
  if (digits.length === 10) return { mobile: digits, country: '' };
  if (digits.length === 11 && digits[0] === '0') return { mobile: digits.slice(1), country: '' };
  if (digits.length > 10 && digits.length <= 13) return { mobile: digits.slice(-10), country: `+${digits.slice(0, digits.length - 10)}` };
  return { mobile: '', country: '' };
}

// What the onboarding form gives for a detail ('' / [] when it has nothing). Never reads author_* keys.
export function derivedAuthor(p: Profile, key: string): string | string[] {
  const contact = (k: string) => given(p[k]);
  switch (key) {
    case 'author_full_name': return contact('contact_person');
    case 'author_name': return contact('contact_person');
    case 'author_mobile': return splitMobile(contact('contact_whatsapp')).mobile;
    case 'author_phone_country': return splitMobile(contact('contact_whatsapp')).country;
    case 'author_age_confirm': return contact('contact_age_confirm');
    case 'author_bio': return contact('contact_bio');
    case 'author_job_title': return contact('contact_designation');
    case 'author_qualification': return contact('contact_qualification');
    case 'author_experience': return contact('contact_experience');
    case 'author_expertise': return items(p['contact_expertise']);
    case 'author_company': return contact('brand_name') || contact('legal_name');
    case 'author_linkedin_url': return contact('contact_linkedin_url');
    case 'author_photo_url': return contact('contact_photo_url');
    default: return '';
  }
}

const own = (p: Profile, key: string): string | string[] => {
  const def = AUTHOR_FIELDS.find((f) => f.key === key);
  if (def?.kind === 'list') return items(p[key]);
  return given(p[key]);
};
const isEmptyVal = (v: string | string[]) => (Array.isArray(v) ? v.length === 0 : v === '');

// The profile with every author_* key filled from the admin's value, else from the onboarding form. Used to build the network calls.
export function authorProfile(p: Profile): Profile {
  const out: Profile = { ...p };
  for (const f of AUTHOR_FIELDS) {
    const mine = own(p, f.key);
    out[f.key] = !isEmptyVal(mine) ? mine : derivedAuthor(p, f.key);
  }
  return out;
}

// For the admin panel: each detail with its current value and where it came from.
export function authorFields(p: Profile) {
  return AUTHOR_FIELDS.map((f) => {
    const mine = own(p, f.key);
    const derived = derivedAuthor(p, f.key);
    const same = JSON.stringify(mine) === JSON.stringify(derived);
    const source = !isEmptyVal(mine) && !same ? 'admin' : !isEmptyVal(derived) ? 'onboarding' : 'missing';
    return {
      key: f.key, label: f.label, kind: f.kind, required: f.required, from: f.from,
      value: !isEmptyVal(mine) ? mine : derived, derived, source,
    };
  });
}

// Checks the values the admin typed (format only: what is missing is listed when a call is built). Returns problems.
export function authorValueProblems(values: Profile): string[] {
  const out: string[] = [];
  for (const r of FORMAT_RULES) for (const k of r.keys) {
    if (!k.startsWith('author_') || !(k in values)) continue;
    const v = given(values[k]);
    if (v && !r.test(v)) out.push(`${AUTHOR_FIELDS.find((f) => f.key === k)?.label.split(' (')[0] ?? k} ${r.msg}`);
  }
  return out;
}

// What to store for the admin's values: a value equal to what the onboarding form gives is NOT stored (the detail keeps following
// the form); an emptied value is cleared. Only known author_* keys are accepted.
export function authorOverrides(p: Profile, values: Profile): Profile {
  const out: Profile = {};
  for (const f of AUTHOR_FIELDS) {
    if (!(f.key in values)) continue;
    const v: string | string[] = f.kind === 'list' ? items(values[f.key]) : given(values[f.key]);
    const d = derivedAuthor(p, f.key);
    out[f.key] = JSON.stringify(v) === JSON.stringify(d) || isEmptyVal(v) ? (f.kind === 'list' ? [] : '') : v;
  }
  return out;
}
