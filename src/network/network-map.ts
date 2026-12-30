import { isNA } from '../customers/profile-required';
import { authorProfile } from './author-details';
import { articleRuleProblems, linkRuleProblems } from '../layers/publish-rules';

// Builds the request bodies for the Openink network API from a customer's Company Profile.
// Field names and rules: "Openink Author and Business Profile API Fields v3" (sheets 1-4) and the network client README.
// Nothing is sent when a body has problems: the whole list is shown first (the sites also refuse a call with any wrong field).

export type Profile = Record<string, unknown>;
export interface Built { payload: Record<string, unknown>; problems: string[] }
export interface NetworkOptions {
  accountType?: 'publisher' | 'organization';
  checkedOffline?: boolean;  // "I checked this person myself and they accepted the Terms & Privacy"
  commsConsent?: boolean;    // consent to email & WhatsApp messages
  businessReviewApproved?: boolean; // "Business checked by you": true + registered ID = Verified Business
  sendNotification?: boolean;
  issueApiKey?: boolean;
  keyLabel?: string;
  registeredAt?: string;     // back-dated account: "Member since" date, YYYY-MM-DD (plugin 4.18.15+), optional
}
export interface CustomerLike { networkRegisteredAt?: string | null; accountEmail?: string | null; contactEmail?: string | null; userName?: string | null; companyName?: string | null; profile?: Profile | null }

const LIST_KEYS = ['secondary_business_categories', 'areas_served', 'brand_usps', 'seed_keywords', 'products_services', 'services_offered', 'ownership', 'author_expertise', 'certifications', 'branches'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const text = (p: Profile, k: string): string => {
  const v = p[k];
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean).join(', ');
  return v == null ? '' : String(v).trim();
};
const list = (p: Profile, k: string): string[] => {
  const v = p[k];
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  if (typeof v === 'string' && v.trim()) return (LIST_KEYS.includes(k) && /\n/.test(v) ? v.split('\n') : v.split(/[\n,]/)).map((x) => x.trim()).filter(Boolean);
  return [];
};
const na = (p: Profile, k: string): boolean => isNA(p[k]);
const https = (u: string): string => (/^https?:\/\//i.test(u) ? u : `https://${u}`);
const cut = (s: string, n: number): string => (s.length > n ? s.slice(0, n) : s);

// Founder Q&A (profile keys founder_qa_1..7), sent as `founder_qa` with the Business Profile call. {Business}, {Domain},
// {Industry} and {Business model} are filled from the customer's profile. Answers: 40-120 words work best, hard cap 700 characters.
export const FOUNDER_QUESTIONS = [
  'Why did you start {Business}?',
  'What problem in {Domain} did you see that others were not solving?',
  'What does {Business} offer, in one or two sentences a first-time customer would understand?',
  'Which of your products or services do customers use most, and why?',
  'What is the biggest change you expect in {Industry} over the next three years?',
  'Why did you choose a {Business model} model for {Business}?',
  'What sets {Business} apart from other {Domain} providers?',
];
export const FOUNDER_MAX = 700;
export function fillQuestion(q: string, p: Profile): string {
  const get = (k: string, d: string) => { const v = text(p, k); return v && !na(p, k) ? v : d; };
  return q.replace(/\{Business model\}/g, get('business_model', 'business')).replace(/\{Business\}/g, get('brand_name', get('legal_name', 'the business')))
    .replace(/\{Domain\}/g, get('business_domain', 'this field')).replace(/\{Industry\}/g, get('industry', 'this industry'));
}

class Collector {
  problems: string[] = [];
  constructor(private p: Profile) {}
  // A required text value. NA is refused (the sites need a real answer).
  req(key: string, label: string, opts: { min?: number; max?: number; re?: RegExp; reMsg?: string } = {}): string {
    const v = text(this.p, key);
    if (!v) { this.problems.push(`${label} is required`); return ''; }
    if (na(this.p, key)) { this.problems.push(`${label} is NA - the network sites need a real value`); return ''; }
    if (opts.min && v.length < opts.min) this.problems.push(`${label} must be at least ${opts.min} characters`);
    if (opts.max && v.length > opts.max) this.problems.push(`${label} must be at most ${opts.max} characters (now ${v.length})`);
    if (opts.re && !opts.re.test(v)) this.problems.push(`${label} ${opts.reMsg || 'is not in the right format'}`);
    return v;
  }
  reqList(key: string, label: string, opts: { min?: number; max?: number } = {}): string[] {
    const v = list(this.p, key);
    if (!v.length) { this.problems.push(`${label} is required`); return []; }
    if (v.length === 1 && isNA(v[0])) { this.problems.push(`${label} is NA - the network sites need a real value`); return []; }
    if (opts.min && v.length < opts.min) this.problems.push(`${label} needs at least ${opts.min}`);
    if (opts.max && v.length > opts.max) this.problems.push(`${label} allows at most ${opts.max} (now ${v.length})`);
    return v;
  }
  // Optional: value or '' (NA counts as not given).
  opt(key: string): string { return na(this.p, key) ? '' : text(this.p, key); }
  optList(key: string): string[] { const v = list(this.p, key); return v.length === 1 && isNA(v[0]) ? [] : v; }
}

export function loginEmail(c: CustomerLike): string { return (c.accountEmail || c.contactEmail || '').trim(); }

function emailProblem(c: CustomerLike, problems: string[]): string {
  const e = loginEmail(c);
  if (!e) problems.push('Registered Email (the login email) is required - set it in Layer 1');
  else if (!EMAIL_RE.test(e)) problems.push('Registered Email is not a valid email address');
  return e;
}

// Username: letters, numbers, . _ - (the sites make one from the email when it is left out).
export function usernameFor(c: CustomerLike): string {
  const base = (c.userName || loginEmail(c).split('@')[0] || '').replace(/[^A-Za-z0-9._-]/g, '').slice(0, 40);
  return base || '';
}

// ---- personal details (Verified Author / account) ----
function person(p: Profile, k: Collector, opts: NetworkOptions): Record<string, unknown> {
  const mobile = k.req('author_mobile', 'Author mobile number', { re: /^\d{10}$/, reMsg: 'must be 10 digits, no country code' });
  // "91", "+91", "(+91)" and "+91 " all mean +91.
  const rawCountry = text(p, 'author_phone_country');
  const digits = rawCountry.replace(/\D/g, '');
  const country = rawCountry ? `+${digits}` : '+91';
  if (!/^\+\d{1,4}$/.test(country)) k.problems.push('Author phone country code must look like +91');
  const age = text(p, 'author_age_confirm');
  if (age !== 'adult') k.problems.push('Age confirmation must be "adult" (minors need guardian details, which the Engine does not collect yet)');
  const full = k.req('author_full_name', 'Author full name');
  const photo = k.req('author_photo_url', 'Author photo (https link)', { re: /^https:\/\/\S+$/i, reMsg: 'must be an https link to a JPG, PNG or WebP image' });
  const linkedin = k.req('author_linkedin_url', 'Author LinkedIn profile', { re: /^(https?:\/\/)?([a-z]{2,3}\.)?linkedin\.com\/(in|company|pub)\/\S+/i, reMsg: 'must be a LinkedIn profile link, personal (linkedin.com/in/...) or company (linkedin.com/company/...)' });
  const expertise = k.reqList('author_expertise', 'Author expertise / topics');
  const out: Record<string, unknown> = {
    full_name: full,
    mobile,
    phone_country: country,
    age_confirm: 'adult',
    author_name: k.opt('author_name') || full,
    bio: k.req('author_bio', 'Author bio', { min: 50, max: 1000 }),
    job_title: k.req('author_job_title', 'Author job title'),
    qualification: k.req('author_qualification', 'Author qualification'),
    experience: k.req('author_experience', 'Author experience'),
    expertise,
    company: k.req('author_company', 'Author works-at company'),
    linkedin_url: 'https://' + linkedin.replace(/^https?:\/\//i, ''), // the sites need https
    photo,
    checked_offline: opts.checkedOffline === true,
    comms_consent: opts.commsConsent === true,
    content_responsibility: text(p, 'content_responsibility') === 'yes',
  };
  if (!opts.checkedOffline) k.problems.push('Tick "I checked this person and they accepted the Terms & Privacy" before sending');
  if (!opts.commsConsent) k.problems.push('Tick the consent to email & WhatsApp messages before sending');
  if (!out.content_responsibility) k.problems.push('Accuracy of Business Information must be confirmed ("yes") in the profile');
  return out;
}

function classification(p: Profile, k: Collector): Record<string, unknown> {
  return {
    industry: k.req('industry', 'Industry'),
    domain: k.req('business_domain', 'Business Domain'),
    sector: k.req('sector', 'Sector'),
  };
}

// Back-dating (plugin 4.18.15+): registered_at is a past date (YYYY-MM-DD) from 2000-01-01; published_at is a past date or
// date and time. Returns an error text or '' when fine. The sites make the final check (they also compare the two dates).
const pad = (n: number) => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
function realDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}
export function registeredAtProblem(v: string): string {
  if (!realDate(v)) return 'Registration date must be a real date like 2026-03-10';
  if (v < '2000-01-01') return 'Registration date cannot be before 2000-01-01';
  if (v >= today()) return 'Registration date must be in the past (before today)';
  return '';
}
export function publishedAtProblem(v: string, registeredAt?: string | null): string {
  const m = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.exec(v);
  if (!m || !realDate(m[1])) return 'Publish date must look like 2026-03-15, 2026-03-15 18:30 or 2026-03-15T18:30:00+05:30';
  if (m[2] !== undefined && (+m[2] > 23 || +m[3] > 59)) return 'Publish date has an invalid time';
  if (m[1] < '2000-01-01') return 'Publish date cannot be before 2000-01-01';
  if (m[1] > today()) return 'Publish date must be in the past (future dates use the normal schedule)';
  if (m[1] === today() && m[2] !== undefined) {
    const t = Date.parse(v.replace(' ', 'T') + (m[4] ? '' : 'Z'));
    if (!Number.isNaN(t) && t > Date.now() + 14 * 3600 * 1000) return 'Publish date must be in the past';
  }
  if (registeredAt && m[1] < registeredAt) return `Publish date is before this account's registration date (${registeredAt}): change one of them`;
  return '';
}

// ---- 1. Login account: POST /openink/v1/accounts ----
export function buildAccount(c: CustomerLike, opts: NetworkOptions): Built {
  // Personal details: the admin's Verified Author values, else the Primary Contact fields of the onboarding form.
  const p = authorProfile(c.profile ?? {});
  const k = new Collector(p);
  const email = emailProblem(c, k.problems);
  const username = usernameFor(c);
  if (!username) k.problems.push('Username is required (set the User Name in Layer 1)');
  const type = opts.accountType === 'organization' ? 'organization' : 'publisher';
  const who = person(p, k, opts);
  const payload: Record<string, unknown> = {
    account_type: type,
    username,
    email,
    ...who,
    ...classification(p, k),
    country: k.req('country', 'Country'),
    profile_state: k.opt('state'),
    profile_city: k.opt('town'),
    send_notification: false, // admin-created accounts never get a login-details mail from the site
  };
  const reg = String(opts.registeredAt ?? '').trim();
  if (reg) {
    const bad = registeredAtProblem(reg);
    if (bad) k.problems.push(bad); else payload.registered_at = reg;
  }
  // The account call names the photo `photo_url`.
  payload.photo_url = who.photo; delete payload.photo;
  delete payload.author_name; delete payload.company;
  if (type === 'organization') {
    const b = buildBusiness(c, { ...opts, businessReviewApproved: false });
    for (const pr of b.problems) if (!k.problems.includes(pr)) k.problems.push(pr);
    for (const key of ['business_name', 'company_website', 'entity_type', 'id_type', 'id_value', 'target_keywords', 'products_services', 'certifications', 'awards', 'social_links', 'registered_address', 'branches', 'ownership']) {
      if (b.payload[key] !== undefined) payload[key] = b.payload[key];
    }
  }
  return { payload, problems: dedupe(k.problems) };
}

// ---- 2. Verified Author: POST /openink/v1/authors ----
export function buildAuthor(c: CustomerLike, opts: NetworkOptions): Built {
  const p = authorProfile(c.profile ?? {});
  const k = new Collector(p);
  const email = emailProblem(c, k.problems);
  const who = person(p, k, opts);
  const payload: Record<string, unknown> = {
    email,
    ...who,
    ...classification(p, k),
    country: k.req('country', 'Country'),
    state: k.opt('state'),
    city: k.opt('town'),
    author_photo_url: who.photo,
    issue_api_key: opts.issueApiKey === true,
  };
  delete payload.photo;
  if (opts.issueApiKey && opts.keyLabel) payload.api_key_label = cut(opts.keyLabel, 60);
  for (const key of ['state', 'city']) if (!payload[key]) delete payload[key];
  return { payload, problems: dedupe(k.problems) };
}

// ---- 3. Business Profile: POST /openink/v1/business-profiles ----
const SOCIAL_PLATFORMS: [string, string][] = [
  ['linkedin', 'LinkedIn'], ['facebook', 'Facebook'], ['instagram', 'Instagram'], ['twitter', 'X'],
  ['threads', 'Threads'], ['pinterest', 'Pinterest'], ['tumblr', 'Tumblr'], ['youtube', 'YouTube'],
];

/** "Udyam certified" / "Aadhar verified" for businesses without a GST/CIN; '' when none applies or not yet checked. */
export function verificationLabel(p: Profile, registered: boolean, checked: boolean): string {
  if (!checked) return '';
  const has = (key: string): boolean => !!text(p, key) && !na(p, key);
  if (registered && (has('gst') || has('cin'))) return ''; // the plugin's own "Verified Business" badge covers it
  if (has('udyam')) return 'Udyam certified';
  if (has('aadhaar')) return 'Aadhar verified';
  return '';
}

export function buildBusiness(c: CustomerLike, opts: NetworkOptions): Built {
  const p = c.profile ?? {};
  const k = new Collector(p);
  const email = emailProblem(c, k.problems);
  const reg = text(p, 'registration_status');
  const registered = reg ? reg === 'Registered' : !['Sole Proprietorship', 'Individual / Freelancer', 'Other', ''].includes(text(p, 'entity_type'));
  const payload: Record<string, unknown> = { email };
  payload.business_name = k.req('legal_name', 'Legal registered name', { max: 200 });
  payload.brand_name = k.req('brand_name', 'Brand name', { max: 120 });
  payload.entity_type = registered ? 'registered' : 'unregistered';
  if (registered) {
    const ids: [string, string][] = [['gst', 'gst'], ['cin', 'cin'], ['udyam', 'udyam']];
    const found = ids.find(([key]) => text(p, key) && !na(p, key));
    if (!found) k.problems.push('A registered business needs a GST, CIN or Udyam number (not NA)');
    else { payload.id_type = found[1]; payload.id_value = text(p, found[0]).toUpperCase(); }
  }
  Object.assign(payload, classification(p, k));
  payload.primary_category = k.req('primary_business_category', 'Primary business category', { max: 120 });
  const second = k.reqList('secondary_business_categories', 'Secondary business categories');
  payload.secondary_category = cut(second.join(', '), 300);
  if (second.join(', ').length > 300) k.problems.push('Secondary business categories are over 300 characters together');
  payload.business_model = k.req('business_model', 'Business model');
  payload.service_area = k.req('service_area', 'Service area');
  payload.area_served = k.reqList('areas_served', 'Areas served');
  payload.country = k.req('country', 'Country');
  payload.state = k.req('state', 'State');
  payload.city = k.req('town', 'Town / City');
  payload.business_about = k.req('business_about', 'About the business', { min: 50, max: 1500 });
  payload.tagline = k.req('tagline', 'Tagline', { max: 120 });
  payload.target_keywords = k.reqList('seed_keywords', 'Seed keywords (target keywords)', { min: 1, max: 10 });
  const products = [...k.reqList('products_services', 'Products'), ...k.optList('services_offered')];
  payload.products_services = products.slice(0, 50).map((n) => ({ name: cut(n, 200), description: '', url: '' }));
  payload.product_short_description = k.req('product_short_description', 'Product short description', { max: 300 });
  payload.content_responsibility = text(p, 'content_responsibility') === 'yes';
  if (!payload.content_responsibility) k.problems.push('Accuracy of Business Information must be confirmed ("yes")');
  payload.logo_url = k.req('logo_url', 'Business logo', { re: /^https:\/\/\S+$/i, reMsg: 'must be an https link to a PNG, JPG or WebP image' });
  const usps = k.reqList('brand_usps', 'Brand USP');
  payload.brand_usp = cut(usps.join(' | '), 300);
  if (usps.join(' | ').length > 300) k.problems.push('Brand USPs are over 300 characters together');
  payload.mission_statement = k.req('mission_statement', 'Mission statement', { max: 500 });
  payload.brand_slogan = k.req('brand_slogan', 'Brand slogan', { max: 100 });
  payload.company_profile = k.req('company_profile', 'Company profile', { max: 3000 });
  const site = k.req('domain', 'Primary website');
  payload.company_website = site ? https(site) : '';
  payload.business_email = k.req('public_email', 'Public email', { re: EMAIL_RE, reMsg: 'must be a valid email' });
  payload.business_phone = k.req('phone', 'Public phone number', { re: /^\+[0-9][0-9\s\-()]{6,18}$/, reMsg: 'must include the country code, e.g. +91 98765 43210' });
  const addr = [k.req('address_line_1', 'Address line 1'), k.opt('address_line_2'), k.opt('town'), k.opt('state'), k.opt('pincode'), k.opt('country')].filter(Boolean).join(', ');
  payload.registered_address = cut(addr, 500);
  payload.ownership = k.reqList('ownership', 'Owners / founders').map((line) => {
    const [name, ...rest] = line.split(/\s+[-–—]\s+/);
    return { name: name.trim(), designation: rest.join(' - ').trim() };
  });
  const social = SOCIAL_PLATFORMS.filter(([key]) => k.opt(key)).map(([key, platform]) => ({ platform, url: k.opt(key) }));
  if (!social.length) k.problems.push('At least one social profile link is required');
  for (const sl of social) if (!/^https?:\/\/\S+$/i.test(sl.url)) k.problems.push(`${sl.platform} link must start with https://`);
  payload.social_links = social;
  payload.founder_qa = FOUNDER_QUESTIONS.map((q, i) => ({
    question: fillQuestion(q, p),
    answer: k.req(`founder_qa_${i + 1}`, `Founder Q&A ${i + 1}`, { max: FOUNDER_MAX }),
  }));
  payload.founded_year = k.req('founded_year', 'Founded year', { re: /^\d{4}$/, reMsg: 'must be a 4-digit year' });
  payload.team_size = k.req('team_size', 'Team size');
  // Verification label (shown as a certification line, never the ID number itself). Only after the admin's
  // "business checked" tick: GST/CIN keep the plugin's own badge; else Udyam -> "Udyam certified";
  // else Aadhaar -> "Aadhar verified" (the Aadhaar number is never sent).
  const certs = k.optList('certifications');
  const label = verificationLabel(p, registered, opts.businessReviewApproved === true);
  if (label && !certs.some((x) => x.toLowerCase() === label.toLowerCase())) certs.unshift(label);
  if (certs.length) payload.certifications = certs;
  const awards = k.opt('awards');
  if (awards) payload.awards = cut(awards, 1000);
  // true + a registered ID = "Verified Business"; otherwise the page says "Verification pending".
  payload.business_review_approved = opts.businessReviewApproved === true && registered;
  return { payload, problems: dedupe(k.problems) };
}

// ---- 4. Publishing API key: POST /openink/v1/api-keys ----
export function buildKeys(c: CustomerLike, opts: NetworkOptions): Built {
  const problems: string[] = [];
  const email = emailProblem(c, problems);
  return { payload: { email, label: cut((opts.keyLabel || 'Openink Engine').trim() || 'Openink Engine', 60) }, problems };
}

export function buildRemove(c: CustomerLike): Built {
  const problems: string[] = [];
  const email = emailProblem(c, problems);
  return { payload: { email, action: 'remove' }, problems };
}

const dedupe = (a: string[]): string[] => a.filter((x, i) => a.indexOf(x) === i);


// ---- Articles (key-free signed publishing, plugin 4.18.12+) ----
export interface ArticleInput {
  ref?: string; title?: string; content?: string; status?: string; subtitle?: string; category?: string; tags?: string | string[];
  featured_image_url?: string; seo_title?: string; meta_description?: string; target_keyword_1?: string; target_keyword_2?: string;
  answer_summary?: string; external_url?: string; published_at?: string; // back-dated article (plugin 4.18.15+)
  target_url?: string; featured_image_alt?: string; check_only?: boolean; // plugin 4.18.21+: exact Target Website Page address, image alt text, screen without saving
  slug?: string; // plugin 4.18.23+, only when editing a published article (same ref): moves it to a new address, the old one redirects (301)
}
export const REF_RE = /^[A-Za-z0-9._:-]{1,100}$/;
const HTTPS_RE = /^https:\/\/[^\s]+$/i;

// Validates the fields and returns the article body without the email (added when sending). Nothing is sent while problems exist.
export function buildArticle(a: ArticleInput, email: string, registeredAt?: string | null): { fields: Record<string, unknown>; problems: string[] } {
  const problems: string[] = [];
  const t = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const ref = t(a.ref, 100);
  if (!ref || !REF_RE.test(ref)) problems.push('Article ref: letters, digits and . _ : - only, up to 100 characters');
  const title = t(a.title, 300);
  if (title.length < 5) problems.push('Title is required (at least 5 characters)');
  const content = typeof a.content === 'string' ? a.content.trim() : '';
  if (content.length < 50) problems.push('Content (HTML) is required');
  if (content.length > 400000) problems.push('Content is too long (limit about 400,000 characters)');
  if (!email) problems.push('Registered Email (the login email) is required - set it in Layer 1');
  else if (!EMAIL_RE.test(email)) problems.push('Registered Email is not a valid email address');
  const status = a.status === 'draft' ? 'draft' : 'publish';
  const img = t(a.featured_image_url, 500);
  if (img && !HTTPS_RE.test(img)) problems.push('Featured image must be an https link');
  // Standing rule, also when the publisher says "publish anyway": a related graphic with alt text and 800+ words (FAQ included). A check-only screening still shows its report.
  if (!a.check_only) problems.push(...articleRuleProblems(content, { imageUrl: img, imageAlt: t(a.featured_image_alt, 150) }), ...linkRuleProblems(content, t(a.target_url, 500)));
  const ext = t(a.external_url, 500);
  if (ext && !/^https?:\/\/[^\s]+$/i.test(ext)) problems.push('External URL must be an http(s) link');
  const tags = (Array.isArray(a.tags) ? a.tags : String(a.tags ?? '').split(','))
    .map((x) => String(x).trim()).filter(Boolean).slice(0, 15).map((x) => x.slice(0, 60));
  const pub = t(a.published_at, 40).replace(/\s+/g, ' ');
  if (pub) { const bad = publishedAtProblem(pub, registeredAt); if (bad) problems.push(bad); }
  const fields: Record<string, unknown> = { ref, title, content, status };
  if (pub) fields.published_at = pub;
  const opt: [string, string, number][] = [['subtitle', 'subtitle', 300], ['category', 'category', 120], ['seo_title', 'seo_title', 200], ['meta_description', 'meta_description', 400],
    ['target_keyword_1', 'target_keyword_1', 120], ['target_keyword_2', 'target_keyword_2', 120], ['answer_summary', 'answer_summary', 1000]];
  for (const [src, dst, max] of opt) { const v = t((a as any)[src], max); if (v) fields[dst] = v; }
  if (tags.length) fields.tags = tags;
  if (img) fields.featured_image_url = img;
  const tu = t(a.target_url, 500);
  if (tu && !/^https?:\/\/[^\s]+$/i.test(tu)) problems.push('Target URL must be an http(s) link');
  else if (tu) fields.target_url = tu;
  const alt = t(a.featured_image_alt, 150);
  if (alt) fields.featured_image_alt = alt;
  if (ext) fields.external_url = ext;
  const slug = t(a.slug, 200);
  if (slug && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) problems.push('Slug: lowercase letters, digits and single hyphens only');
  else if (slug) fields.slug = slug;
  return { fields, problems };
}
