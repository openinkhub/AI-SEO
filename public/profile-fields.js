// Shared onboarding/Company-Profile field schema - the single source of
// truth for both the Admin dashboard's Profile tab (dashboard.html) and
// the public customer-facing onboarding form (onboarding.html). Decided
// 2026-10-06 ("wp plugin will be only customer view portal" / onboarding
// now lives in the Engine): kept in exactly one file, loaded by both
// pages via a plain <script> tag (no bundler in this interim static-HTML
// setup), so the two forms can never drift into different field sets.
// Mirrors WP's KP21_Onboarding fields - see customer.entity.ts's comment
// on Customer.profile for the full provenance.
//
// Expanded 2026-10-07: the original list only covered ~31 of the real
// ~75 fields in KP21_Onboarding::fields() (class-kp21-onboarding.php) -
// after the real WP customer-profile pull, Admin reported "not all field
// as per Onboarding Form". The import itself always stored the WP
// snapshot verbatim into Customer.profile regardless of this list (it's
// a schemaless JSON blob) - this file only controls what the dashboard
// and onboarding form can SHOW/EDIT. Now matches WP's fields() 1:1.
var ProfileFields = (function () {
  var ARRAY_PROFILE_FIELDS = [
    'secondary_business_categories', 'areas_served', 'brand_usps',
    'target_customer_segments', 'secondary_websites', 'seed_keywords', 'target_pages',
    'locations', 'products_services', 'services_offered', 'competitors',
    'branches', 'group_companies', 'nameservers', 'ownership', 'author_expertise', 'contact_expertise'
  ];
  var LONGTEXT_PROFILE_FIELDS = ['company_profile', 'mission_statement', 'business_about', 'author_bio', 'contact_bio', 'founder_qa_1', 'founder_qa_2', 'founder_qa_3', 'founder_qa_4', 'founder_qa_5', 'founder_qa_6', 'founder_qa_7'];
  var PROFILE_FIELD_GROUPS = [
    { title: 'Business Identity', fields: [
      ['brand_name', 'Brand Name'], ['legal_name', 'Legal Registered Name'],
      ['entity_type', 'Type of Registered Entity'], ['founded_year', 'Founded Year'],
      ['industry', 'Industry'], ['business_domain', 'Business Domain'], ['sector', 'Sector'],
      ['primary_business_category', 'Primary Business Category'],
      ['secondary_business_categories', 'Secondary Business Categories (up to 5)'],
      ['business_model', 'Business Model'], ['service_area', 'Service Area'],
      ['areas_served', 'Areas Served (cities/states/regions)'], ['tagline', 'Tagline'],
      ['product_short_description', 'Product Short Description (max 300 chars)'],
      ['brand_usps', 'Brand USP (max 3)'],
      ['mission_statement', 'Mission Statement'], ['brand_slogan', 'Brand Slogan'],
      ['company_profile', 'Company Profile (max 3,000 characters)'],
      ['business_about', 'About the Business (50-1,500 characters)'],
      ['logo_url', 'Business Logo (https link, or upload PNG/JPG/WebP up to 2 MB)'],
      ['ownership', 'Owners / Founders (one per line: Name - Designation)'],
      ['team_size', 'Team Size (e.g. 11-50 or 200+)'],
      ['content_responsibility', 'Accuracy of Business Information'] ] },
    { title: 'NAP & Primary Contact', fields: [
      ['phone', 'Public Phone Number'], ['whatsapp', 'WhatsApp Number'],
      ['public_email', 'Public Email'],
      ['address_line_1', 'Address Line 1'], ['address_line_2', 'Address Line 2'],
      ['town', 'Town / City'], ['state', 'State'], ['country', 'Country'], ['pincode', 'PIN Code'],
      // The primary contact is also the Verified Author on the Openink network (admin only: the admin can change or fill these
      // in Profile > Account > Openink Network). The last 7 are mandatory (no NA); a value that is given must have the right shape.
      ['contact_person', 'Contact Person Full Name (also your author name on the Openink network)'], ['contact_designation', 'Designation / Job Title'],
      ['contact_whatsapp', 'Contact Person Mobile / WhatsApp (10 digits; add +country code if outside India)'],
      ['contact_age_confirm', 'Contact Person Age Confirmation'],
      ['contact_bio', 'Contact Person Bio (50-1,000 characters)'],
      ['contact_qualification', 'Contact Person Qualification'],
      ['contact_experience', 'Contact Person Experience (e.g. 8 years in B2B marketing)'],
      ['contact_expertise', 'Contact Person Expertise / Topics'],
      ['contact_linkedin_url', 'Contact Person LinkedIn Profile (personal https://www.linkedin.com/in/... or company https://www.linkedin.com/company/...)'],
      ['contact_photo_url', 'Contact Person Photo (https link, or upload JPG/PNG/WebP up to 2 MB)'] ] },
    { title: 'Web & Keywords', fields: [
      ['domain', 'Primary Website'], ['target_page', 'Target Page'],
      ['secondary_websites', 'Secondary Websites (up to 5)'],
      ['target_customer_segments', 'Target Customer Segments (5)'],
      ['seed_keywords', 'Seed Keywords (5)'],
      ['target_pages', 'Website Pages to build links to (one full link per line)'],
      ['locations', 'Target Locations (5)'],
      ['products_services', 'Products'], ['services_offered', 'Services Offered'],
      ['competitors', 'Competitor Domains (5)'],
      ['branches', 'Branches (one summary per line)'],
      ['group_companies', 'Group Companies'] ] },
    { title: 'Social Profiles (at least 1 required)', fields: [
      ['linkedin', 'LinkedIn URL'], ['facebook', 'Facebook URL'],
      ['instagram', 'Instagram URL'], ['twitter', 'X / Twitter URL'],
      ['threads', 'Threads URL'], ['pinterest', 'Pinterest URL'],
      ['tumblr', 'Tumblr URL'], ['youtube', 'YouTube URL'] ] },
    { title: 'Legal & Certifications (at least 1 field required; tick NA if not applicable)', fields: [
      ['registration_status', 'Registered / Not registered Entity'], ['aadhaar', 'Aadhaar Number'],
      ['trademark', 'Trademark'], ['patent', 'Patent'], ['copyright', 'Copyright'],
      ['design_patent', 'Design Patent'], ['certifications', 'Certifications'],
      ['licenses', 'Licenses'], ['gst', 'GST'], ['cin', 'CIN'], ['udyam', 'Udyam'],
      ['iso', 'ISO'], ['awards', 'Awards'], ['govt_recognition', 'Government Recognition'] ] },
    // Founder Q&A: sent as founder_qa with the Business Profile call. Answers 40-120 words work best, hard cap 700 characters.
    // {Business} / {Domain} / {Industry} / {Business model} in the question are filled from the profile when it is sent.
    { title: 'Founder Q&A - Openink Network (all fields mandatory; 40-120 words each, max 700 characters)', fields: [
      ['founder_qa_1', 'Q1. Why did you start your business?'],
      ['founder_qa_2', 'Q2. What problem in your domain did you see that others were not solving?'],
      ['founder_qa_3', 'Q3. What does your business offer, in one or two sentences a first-time customer would understand?'],
      ['founder_qa_4', 'Q4. Which of your products or services do customers use most, and why?'],
      ['founder_qa_5', 'Q5. What is the biggest change you expect in your industry over the next three years?'],
      ['founder_qa_6', 'Q6. Why did you choose your business model for your business?'],
      ['founder_qa_7', 'Q7. What sets your business apart from other providers in your domain?'] ] }
  ];
  // Admin-only sections shown in Profile > Settings (Layer 3), next to Business Resolution Mapping - not part of the customer's
  // Company Profile or onboarding form. Same profile keys as before, so saved values are unchanged.
  var SETTINGS_FIELD_GROUPS = [
    { title: 'Google & Analytics IDs (admin only; only required for SEO)', fields: [
      ['gsc_property', 'Google Search Console Property URL'],
      ['ga4_property', 'GA4 Property ID'], ['gtm_container', 'GTM Container ID'],
      ['gam_network', 'Google Ad Manager Network Code'],
      ['gmc_account', 'Google Merchant Center Account ID'],
      ['google_ads_id', 'Google Ads Customer ID'],
      ['gmb_url', 'Google Business Profile URL'],
      ['youtube_channel_url', 'YouTube Channel URL'] ] },
    { title: 'Hosting & DNS (admin only; sensitive - handle with care; only required for SEO)', fields: [
      ['hosting_provider', 'Web Hosting Provider'], ['hosting_account', 'Hosting Account / Customer ID'],
      ['hosting_url', 'Hosting Control Panel URL'], ['hosting_owner_email', 'Hosting Account Owner Email'],
      ['hosting_access_type', 'Hosting Access Type / Details'],
      ['dns_registrar', 'Domain Registrar'], ['dns_provider', 'DNS Provider'],
      ['dns_url', 'Domain / DNS Management URL'], ['dns_account', 'DNS Account / Customer ID'],
      ['dns_owner_email', 'DNS Account Owner Email'], ['nameservers', 'Nameservers'],
      ['dns_access_type', 'DNS Access Type / Details'] ] }
  ];
  // Added 2026-10-07: Hostinger's edge CDN (hcdn) returns a bare 403
  // "Forbidden" for any request body with more than 10 leaf values, and
  // every array ELEMENT counts as one (confirmed by bisection against the
  // live site: one key holding an array of 10 passes, 11 is blocked; a key
  // count alone is not the limit). Splits a section's values into request
  // bodies of at most maxLeaves leaves. A list longer than maxLeaves can't
  // be split across requests (the server-side merge would replace it), so
  // it is sent as one newline-joined string; the server turns that back
  // into an array (src/customers/profile-normalize.ts).
  function chunkProfile(profile, maxLeaves) {
    var chunks = [], cur = {}, n = 0, count = 0;
    Object.keys(profile).forEach(function (k) {
      var v = profile[k];
      if (Array.isArray(v) && v.length > maxLeaves) v = v.join('\n');
      var w = Array.isArray(v) ? v.length : 1;
      if (count > 0 && n + w > maxLeaves) { chunks.push(cur); cur = {}; n = 0; count = 0; }
      cur[k] = v; n += w; count++;
    });
    if (count > 0) chunks.push(cur);
    return chunks;
  }

  // ---- Mandatory fields (decided 2026-11-28, from "Openink Author and Business Profile API Fields v3", sheet 3 Business Profile) ----
  // Every field the sheet marks Required is mandatory here; a Save is blocked until the whole Company Profile passes validate().
  // Mirrored on the server in src/customers/profile-required.ts - change both together.
  var MANDATORY_KEYS = [
    'legal_name', 'brand_name', 'entity_type', 'industry', 'business_domain', 'sector', 'primary_business_category',
    'secondary_business_categories', 'business_model', 'service_area', 'areas_served', 'country', 'state', 'town',
    'business_about', 'tagline', 'seed_keywords', 'products_services', 'product_short_description', 'content_responsibility',
    'logo_url', 'brand_usps', 'mission_statement', 'brand_slogan', 'company_profile', 'domain', 'public_email', 'phone',
    'address_line_1', 'ownership', 'founded_year', 'team_size',
    'services_offered', 'competitors',
    // Required by the Openink network API (Business Profile sheet 3): see API_REQUIRED_KEYS. The Verified Author details are admin only: they come
    // from the Primary Contact fields (mandatory below) or are typed by the admin (Openink Network panel).
    'registration_status',
    // Primary contact details that also become the Verified Author (the admin can still override them in the Openink Network panel).
    'contact_age_confirm', 'contact_bio', 'contact_qualification', 'contact_experience', 'contact_expertise', 'contact_linkedin_url', 'contact_photo_url',
    'founder_qa_1', 'founder_qa_2', 'founder_qa_3', 'founder_qa_4', 'founder_qa_5', 'founder_qa_6', 'founder_qa_7'
  ];
  // Legal & Certifications: the section needs at least one field filled (a value, or NA).
  var LEGAL_KEYS = [
    'registration_status', 'aadhaar', 'trademark', 'patent', 'copyright', 'design_patent', 'certifications',
    'licenses', 'gst', 'cin', 'udyam', 'iso', 'awards', 'govt_recognition'
  ];
  // Every field can be answered "NA" (tick the NA box) when it does not apply - EXCEPT the fields the Openink network
  // API requires (Business Profile call): the sites refuse a missing or NA value, so these need a real
  // answer and show no NA box. Registered / Not registered carries its own "not" answer.
  var API_REQUIRED_KEYS = [
    'legal_name', 'brand_name', 'registration_status', 'industry', 'business_domain', 'sector', 'primary_business_category',
    'secondary_business_categories', 'business_model', 'service_area', 'areas_served', 'country', 'state', 'town',
    'business_about', 'tagline', 'seed_keywords', 'products_services', 'product_short_description', 'content_responsibility',
    'logo_url', 'brand_usps', 'mission_statement', 'brand_slogan', 'company_profile', 'domain', 'public_email', 'phone',
    'address_line_1', 'ownership', 'founded_year', 'team_size',
    'contact_age_confirm', 'contact_bio', 'contact_qualification', 'contact_experience', 'contact_expertise', 'contact_linkedin_url', 'contact_photo_url',
    'founder_qa_1', 'founder_qa_2', 'founder_qa_3', 'founder_qa_4', 'founder_qa_5', 'founder_qa_6', 'founder_qa_7'
  ];
  var NO_NA_KEYS = API_REQUIRED_KEYS;
  // Also no NA tick on the Primary Contact details that become the Verified Author (NA would mean nothing there: leave them blank).
  var NO_NA_BOX = API_REQUIRED_KEYS.concat(['contact_person', 'contact_designation', 'contact_whatsapp']);
  function isNA(v) {
    if (Array.isArray(v)) return v.length === 1 && isNA(v[0]);
    return String(v == null ? '' : v).trim().toUpperCase() === 'NA';
  }
  var SOCIAL_KEYS = ['linkedin', 'facebook', 'instagram', 'twitter', 'threads', 'pinterest', 'tumblr', 'youtube'];
  var UNREGISTERED_TYPES = ['Sole Proprietorship', 'Individual / Freelancer', 'Other'];
  // key -> short label
  var LABELS = {};
  PROFILE_FIELD_GROUPS.concat(SETTINGS_FIELD_GROUPS).forEach(function (g) { g.fields.forEach(function (f) { LABELS[f[0]] = f[1].replace(/\s*\(.*?\)\s*/g, ' ').trim(); }); });
  var FLAG_FIELDS = {
    content_responsibility: [['', '— select —'], ['yes', 'Yes - I confirm the business information is accurate']],
    registration_status: [['', '— select —'], ['Registered', 'Registered'], ['Not registered', 'Not registered']],
    contact_age_confirm: [['', '— select —'], ['adult', 'Adult - the person is 18 or older']]
  };
  // Photos: paste a link or upload a file (same endpoint as the business logo).
  var PHOTO_KEYS = ['logo_url', 'contact_photo_url'];
  var MAXLEN = { legal_name: 200, brand_name: 120, primary_business_category: 120, tagline: 120, brand_slogan: 100, mission_statement: 500, product_short_description: 300, company_profile: 3000, business_about: 1500, founder_qa_1: 700, founder_qa_2: 700, founder_qa_3: 700, founder_qa_4: 700, founder_qa_5: 700, founder_qa_6: 700, founder_qa_7: 700 };
  // Short form (Guest Post / Backlinks 500 / 1000): Verified Author details + website pages + seed keywords, `slots` of each (repeats allowed, except 1000 Backlinks: all different).
  // Mirrors LIGHT_KEYS / validateLightProfile in src/customers/profile-required.ts.
  var LIGHT_KEYS = ['brand_name', 'contact_person', 'contact_designation', 'contact_whatsapp', 'contact_age_confirm', 'contact_bio', 'contact_qualification',
    'contact_experience', 'contact_expertise', 'contact_linkedin_url', 'contact_photo_url', 'content_responsibility', 'target_pages', 'seed_keywords'];
  // Guest Post plans also need the business classification and location (mirrors GUEST_EXTRA_KEYS on the server).
  var GUEST_EXTRA_KEYS = ['industry', 'business_domain', 'sector', 'primary_business_category', 'secondary_business_categories', 'business_model', 'service_area', 'areas_served', 'country', 'state', 'town'];
  var mode = 'full', slots = 6, guest = false, unique = false, tagline = true;
  // t = false hides the Tagline (it belongs to the Business Profile only).
  function setMode(m, n, g, u, t) { tagline = t !== false; mode = m === 'light' ? 'light' : 'full'; slots = n > 0 ? n : 6; guest = mode === 'light' && !!g; unique = mode === 'light' && !!u; }
  function normKw(t) { return String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function normPg(t) { return String(t || '').trim().toLowerCase().replace(/#.*$/, '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, ''); }
  function repeats(list, fn) { var seen = {}, rep = []; list.forEach(function (x) { var k = fn(x); if (!k) return; if (seen[k] && rep.indexOf(x) === -1 && !rep.some(function (r) { return fn(r) === k; })) rep.push(x); seen[k] = true; }); return rep; }
  function lightKeys() { return guest ? LIGHT_KEYS.concat(GUEST_EXTRA_KEYS) : LIGHT_KEYS; }
  function isLight() { return mode === 'light'; }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function lightGroups() {
    var by = {};
    PROFILE_FIELD_GROUPS.forEach(function (g) { g.fields.forEach(function (f) { by[f[0]] = f; }); });
    function pick(keys) { return keys.map(function (k) { return by[k]; }); }
    return [
      { title: 'Verified Author details (13 fields on the Openink network)', fields: pick(['brand_name', 'contact_person', 'contact_designation', 'contact_whatsapp', 'contact_age_confirm', 'contact_bio', 'contact_qualification', 'contact_experience', 'contact_expertise', 'contact_linkedin_url', 'contact_photo_url', 'content_responsibility']) },
      ].concat(guest ? [{ title: 'Business details (needed for your Guest Post author and business pages)', fields: pick(GUEST_EXTRA_KEYS) }] : []).concat([
      { title: 'Website pages', fields: [['target_pages', plural(slots, 'page link') + ' of your website we should build links to (one full https link per line; ' + (unique ? 'every page must be different' : 'the same page may be repeated') + '). Page 1 goes with keyword 1, page 2 with keyword 2, and so on']] },
      { title: 'Seed keywords', fields: [['seed_keywords', plural(slots, 'seed keyword') + ' (one per line; ' + (unique ? 'every keyword must be different' : 'the same keyword may be repeated') + '). Keyword 1 goes with page 1, keyword 2 with page 2, and so on']] }
    ]);
  }
  function groups() {
    if (mode === 'light') return lightGroups();
    if (tagline) return PROFILE_FIELD_GROUPS;
    return PROFILE_FIELD_GROUPS.map(function (g) { return Object.assign({}, g, { fields: g.fields.filter(function (f) { return f[0] !== 'tagline'; }) }); });
  }
  function validateLight(profile, partial) {
    profile = profile || {};
    var out = [];
    function bad(key, msg) { out.push({ key: key, label: LABELS[key] || key, msg: msg }); }
    lightKeys().forEach(function (k) {
      if (partial && !(k in profile)) return;
      var v = val(profile, k);
      if (empty(v)) { bad(k, 'is required'); return; }
      if (isNA(v)) { bad(k, 'cannot be NA'); return; }
      if (MAXLEN[k] && !Array.isArray(v) && v.length > MAXLEN[k]) bad(k, 'is too long (max ' + MAXLEN[k] + ' characters)');
      else if (k === 'content_responsibility' && v !== 'yes') bad(k, 'must be confirmed (yes)');
      else if (k === 'secondary_business_categories' && v.length > 5) bad(k, 'allows up to 5 categories');
      else if (k === 'seed_keywords' && v.length !== slots) bad(k, 'needs exactly ' + plural(slots, 'keyword') + ' (you gave ' + v.length + ')');
      else if (k === 'target_pages') {
        if (v.length !== slots) bad(k, 'needs exactly ' + plural(slots, 'page link') + ' (you gave ' + v.length + ')');
        else if (v.some(function (u) { return !/^https?:\/\/[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(\/\S*)?$/i.test(u); })) bad(k, 'must be full page links starting with https://');
      }
      if (unique && (k === 'seed_keywords' || k === 'target_pages') && v.length) {
        var rep = repeats(v, k === 'seed_keywords' ? normKw : normPg);
        if (rep.length) bad(k, 'must all be different - no repeats allowed for Backlinks 500 / 1000 (repeated: ' + rep.slice(0, 3).join(', ') + ')');
      }
    });
    FORMAT_RULES.forEach(function (r) { r.keys.forEach(function (k) {
      if (lightKeys().indexOf(k) === -1 || (partial && !(k in profile))) return;
      var v = val(profile, k);
      if (Array.isArray(v) || v === '' || isNA(v)) return;
      if (!r.test(v)) bad(k, r.msg);
    }); });
    return out;
  }
  function isMandatory(key) { return mode === 'light' ? lightKeys().indexOf(key) !== -1 : (MANDATORY_KEYS.indexOf(key) !== -1 && !(key === 'tagline' && !tagline)); }
  function reqMark(key) { return isMandatory(key) ? ' <b class="req" title="Mandatory">*</b>' : ''; }
  function val(p, k) {
    var v = p[k];
    if (Array.isArray(v)) return v.map(function (x) { return String(x).trim(); }).filter(Boolean);
    return v == null ? '' : String(v).trim();
  }
  function empty(v) { return Array.isArray(v) ? v.length === 0 : v === ''; }
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  function reg_bad(p) { var r = val(p, 'registration_status'); return r !== '' && !isNA(r) && r !== 'Registered' && r !== 'Not registered'; }
  // Primary Contact details: a value that is given must have the right shape (mirrors FORMAT_RULES in profile-required.ts).
  var FORMAT_RULES = [
    { keys: ['contact_age_confirm'], test: function (t) { return t === 'adult'; }, msg: 'must be confirmed as adult' },
    { keys: ['contact_bio'], test: function (t) { return t.length >= 50 && t.length <= 1000; }, msg: 'must be 50-1,000 characters' },
    { keys: ['contact_linkedin_url'], test: function (t) { return /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/(in|company)\/\S+/i.test(t); }, msg: 'must be a LinkedIn personal (linkedin.com/in/...) or company (linkedin.com/company/...) link' },
    { keys: ['contact_photo_url'], test: function (t) { return /^https:\/\/\S+$/i.test(t); }, msg: 'must be an https link to a JPG, PNG or WebP image' }
  ];
  // Returns [{ key, label, msg }]; partial=true checks only the keys present (and never the cross-field rules).
  function validate(profile, partial) {
    if (mode === 'light') return validateLight(profile, partial);
    profile = profile || {};
    var out = [];
    function bad(key, msg) { out.push({ key: key, label: LABELS[key] || key, msg: msg }); }
    MANDATORY_KEYS.forEach(function (k) {
      if (k === 'tagline' && !tagline) return;
      if (partial && !(k in profile)) return;
      var v = val(profile, k);
      if (empty(v)) { bad(k, 'is required'); return; }
      if (isNA(v)) {
        if (NO_NA_KEYS.indexOf(k) !== -1) bad(k, 'cannot be NA - the Openink network needs a real value');
        return; // NA = answered, not applicable
      }
      if (MAXLEN[k] && v.length > MAXLEN[k]) bad(k, 'is too long (max ' + MAXLEN[k] + ' characters)');
      else if (k === 'business_about' && (v.length < 50 || v.length > 1500)) bad(k, 'must be 50-1,500 characters');
      else if (k === 'founded_year' && !(/^\d{4}$/.test(v) && +v >= 1800 && +v <= new Date().getFullYear())) bad(k, 'must be a 4-digit year, not in the future');
      else if (k === 'public_email' && !EMAIL_RE.test(v)) bad(k, 'must be a valid email');
      else if (k === 'phone' && !/^\+[0-9][0-9\s\-()]{6,18}$/.test(v)) bad(k, 'must include the country code, e.g. +91 98765 43210');
      else if (k === 'domain' && !/^(https?:\/\/)?[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(\/\S*)?$/i.test(v)) bad(k, 'must be a website address');
      else if (k === 'logo_url' && !/^https:\/\/\S+$/i.test(v)) bad(k, 'must be an https link');
      else if (k === 'content_responsibility' && v !== 'yes') bad(k, 'must be confirmed');
      else if (k === 'seed_keywords' && v.length > 10) bad(k, 'allows 1-10 keywords');
    });
    FORMAT_RULES.forEach(function (r) { r.keys.forEach(function (k) {
      if (partial && !(k in profile)) return;
      var v = val(profile, k);
      if (Array.isArray(v) || v === '' || isNA(v)) return;
      if (!r.test(v)) bad(k, r.msg);
    }); });
    function filled(k) { return !empty(val(profile, k)); }
    function real(k) { var v = val(profile, k); return !empty(v) && !isNA(v); }
    if (!partial) {
      if (!SOCIAL_KEYS.some(function (k) { return real(k) && /^https?:\/\/\S+$/i.test(String(val(profile, k))); })) bad('linkedin', 'needs at least one real social profile link (https://..., not NA)');
      if (!LEGAL_KEYS.some(filled)) bad('registration_status', 'needs at least one Legal & Certifications field filled (or NA)');
      var et = val(profile, 'entity_type');
      var reg = val(profile, 'registration_status');
      // The explicit Registered / Not registered answer decides; without it the entity type does.
      var needsReg = reg ? reg === 'Registered' : (et && UNREGISTERED_TYPES.indexOf(et) === -1);
      if (needsReg && !['gst', 'cin', 'udyam'].some(real)) bad('gst', 'needs a real GST, CIN or Udyam number (not NA) for a registered business');
    }
    if (!(partial && !('registration_status' in profile)) && reg_bad(profile)) bad('registration_status', 'must be Registered or Not registered');
    if (!(partial && !('aadhaar' in profile))) {
      var ad = String(val(profile, 'aadhaar'));
      if (ad && !isNA(ad) && !/^[2-9]\d{11}$/.test(ad.replace(/[\s-]/g, ''))) bad('aadhaar', 'must be a 12-digit Aadhaar number');
    }
    ['gst', 'cin', 'udyam'].forEach(function (k) {
      if (partial && !(k in profile)) return;
      var v = String(val(profile, k)).toUpperCase();
      if (!v || isNA(v)) return;
      if (k === 'gst' && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(v)) bad(k, 'must be a valid 15-character GSTIN');
      if (k === 'cin' && !/^[A-Z]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/.test(v)) bad(k, 'must be a valid 21-character CIN');
      if (k === 'udyam' && !/^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/.test(v)) bad(k, 'must look like UDYAM-XX-00-0000000');
    });
    return out;
  }
  // All profile inputs under rootEl as { key: value | [lines] }.
  function collectAll(rootEl) {
    var o = {};
    Array.prototype.forEach.call(rootEl.querySelectorAll('[data-key]'), function (el) {
      var k = el.getAttribute('data-key');
      o[k] = ARRAY_PROFILE_FIELDS.indexOf(k) !== -1 ? el.value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean) : el.value;
    });
    return o;
  }
  function highlight(rootEl, problems) {
    Array.prototype.forEach.call(rootEl.querySelectorAll('.profile-field.missing'), function (l) { l.classList.remove('missing'); });
    var first = null;
    problems.forEach(function (p) {
      var el = rootEl.querySelector('[data-key="' + p.key + '"]');
      var lab = el && el.closest('.profile-field');
      if (lab) { lab.classList.add('missing'); if (!first) first = lab; }
    });
    if (first && first.scrollIntoView) first.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function summary(problems) {
    var shown = problems.slice(0, 6).map(function (p) { return p.label + ' ' + p.msg; }).join('; ');
    return 'Not saved - ' + problems.length + ' mandatory item' + (problems.length === 1 ? '' : 's') + ' to fix: ' + shown + (problems.length > 6 ? ' (+' + (problems.length - 6) + ' more, highlighted in red)' : '.');
  }
  // One control for a field (the admin Profile tab and the onboarding form share it).
  // Every field except NO_NA_KEYS also gets a "NA" tick: NA is stored as the value "NA" and the box is locked.
  function controlHtml(key, value, isArray, isLong) {
    function e(s) { return bEsc(s); }
    if (FLAG_FIELDS[key]) {
      return '<select data-key="' + key + '">' + FLAG_FIELDS[key].map(function (o) { return '<option value="' + o[0] + '"' + (String(value) === o[0] ? ' selected' : '') + '>' + e(o[1]) + '</option>'; }).join('') + '</select>';
    }
    var na = isNA(value);
    var dis = na ? ' disabled' : '';
    // No NA tick on the fields the Openink network API requires (the sites refuse NA).
    var box = (NO_NA_BOX.indexOf(key) !== -1 || (mode === 'light' && LIGHT_KEYS.indexOf(key) !== -1)) ? '' : '<label class="na-box"><input type="checkbox" data-na-for="' + key + '"' + (na ? ' checked' : '') + ' style="width:auto;margin:0;"> <em style="font-style:normal">NA (not applicable)</em></label>';
    if (isArray || isLong) return '<textarea data-key="' + key + '" rows="' + (isArray ? 3 : 4) + '"' + dis + '>' + e(value) + '</textarea>' + box;
    var logo = PHOTO_KEYS.indexOf(key) !== -1 ? logoHtml(key, value) : '';
    return '<input data-key="' + key + '" value="' + e(value) + '"' + dis + ' />' + logo + box;
  }
  // Business logo: paste a link OR upload a file (the page sets ProfileFields.logoUploader(file) -> Promise<{url}>).
  function logoHtml(key, value) {
    var u = /^https:\/\/\S+$/i.test(String(value || '')) ? String(value) : '';
    return '<span class="logo-up"><span class="logo-row"><input type="file" data-logo-file="' + key + '" accept="image/png,image/jpeg,image/webp"> ' +
      '<small class="logo-msg">or upload a PNG / JPG / WebP file (max 2 MB)</small></span>' +
      '<img class="logo-prev" alt="Logo preview" src="' + bEsc(u) + '"' + (u ? '' : ' style="display:none"') + '></span>';
  }
  function setLogoPreview(wrap, url) {
    var img = wrap && wrap.querySelector('.logo-prev');
    if (!img) return;
    var ok = /^https:\/\/\S+$/i.test(url || '');
    img.style.display = ok ? '' : 'none';
    if (ok) img.src = url; else img.removeAttribute('src');
  }
  function uploadLogo(inputEl) {
    var wrap = inputEl.closest('.profile-field');
    var msg = wrap.querySelector('.logo-msg');
    var pkey = inputEl.getAttribute('data-logo-file') || 'logo_url';
    var el = wrap.querySelector('[data-key="' + pkey + '"]');
    var f = inputEl.files && inputEl.files[0];
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) { msg.textContent = 'The logo is over 2 MB.'; msg.style.color = '#dc2626'; inputEl.value = ''; return; }
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { msg.textContent = 'Choose a PNG, JPG or WebP image.'; msg.style.color = '#dc2626'; inputEl.value = ''; return; }
    if (!api.logoUploader) { msg.textContent = 'Upload is not available here.'; msg.style.color = '#dc2626'; return; }
    msg.textContent = 'Uploading…'; msg.style.color = '';
    inputEl.disabled = true;
    api.logoUploader(f).then(function (r) {
      var na = wrap.querySelector('[data-na-for="' + pkey + '"]');
      if (na && na.checked) { na.checked = false; applyNA(na, false); }
      el.value = r.url; el.disabled = false;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      msg.textContent = 'Uploaded. The link is filled in above - save the section to keep it.'; msg.style.color = '#16a34a';
    }).catch(function (err) {
      msg.textContent = 'Upload failed: ' + (err && err.message ? err.message : 'error'); msg.style.color = '#dc2626';
    }).then(function () { inputEl.disabled = false; inputEl.value = ''; });
  }
  var api = {};
  // Applies every NA tick under rootEl to its field (also after a taxonomy dropdown was built in front of it).
  function syncNA(rootEl) {
    Array.prototype.forEach.call(rootEl.querySelectorAll('input[data-na-for]'), function (cb) { applyNA(cb, false); });
  }
  function applyNA(cb, fromClick) {
    var key = cb.getAttribute('data-na-for');
    var wrap = cb.closest('.profile-field');
    var el = wrap && wrap.querySelector('[data-key="' + key + '"]');
    if (!el) return;
    var tax = el.previousElementSibling && el.previousElementSibling.classList && el.previousElementSibling.classList.contains('tax-select') ? el.previousElementSibling : null;
    if (cb.checked) {
      el.value = 'NA';
      el.disabled = true;
      el.style.display = '';
      if (tax) tax.style.display = 'none';
    } else {
      el.disabled = false;
      if (fromClick || isNA(el.value)) el.value = '';
      if (tax) {
        // Keep the chosen taxonomy value (only a cleared field goes back to "Select").
        tax.style.display = '';
        var cur = el.value, has = false;
        Array.prototype.forEach.call(tax.options, function (o) { if (o.value === cur) has = true; });
        if (!cur) { tax.value = ''; el.style.display = 'none'; }
        else if (has) { tax.value = cur; el.style.display = 'none'; }
        else { tax.value = '__new__'; el.style.display = ''; }
      }
    }
    if (fromClick) el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('change', function (ev) {
      var t = ev.target;
      if (t && t.getAttribute && t.getAttribute('data-na-for')) applyNA(t, true);
      else if (t && t.hasAttribute && t.hasAttribute('data-logo-file')) uploadLogo(t);
    });
    document.addEventListener('input', function (ev) {
      var t = ev.target;
      if (t && t.getAttribute && PHOTO_KEYS.indexOf(t.getAttribute('data-key')) !== -1) setLogoPreview(t.closest('.profile-field'), t.value);
    });
  }
  (function () {
    if (typeof document === 'undefined' || document.getElementById('pf-req-css')) return;
    var st = document.createElement('style'); st.id = 'pf-req-css';
    st.textContent = '.logo-up{display:flex;flex-direction:column;gap:4px;margin-top:4px}.logo-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.profile-field .logo-row input[type=file]{width:auto!important;padding:2px!important;border:0!important;font-size:12px}.logo-msg{font-size:11px;color:#6b7280}.logo-prev{max-width:140px;max-height:64px;object-fit:contain;border:1px solid #e5e7eb;border-radius:6px;background:#fff}.profile-field .na-box input{padding:0!important;border:0!important;width:auto!important;background:none!important}.na-box{display:flex;flex-direction:row;align-items:center;gap:5px;margin-top:4px;font-size:11px;font-weight:400;color:#6b7280;cursor:pointer}.req{color:#dc2626}.profile-field.missing>span{color:#dc2626}.profile-field.missing input,.profile-field.missing textarea,.profile-field.missing select{border-color:#dc2626!important;background:#fef2f2}';
    document.head.appendChild(st);
  })();

  // ---- Billing details (decided 2026-10-07) ---------------------------
  // Asked for on the onboarding form, shown/editable on the admin's
  // Profile > Billing page. Stored in Customer.profile under billing_* keys
  // (8 scalar values, so one request fits Hostinger's edge limit). Kept out
  // of PROFILE_FIELD_GROUPS on purpose: Layer 2 must not show a second copy.
  var BILLING_KEYS = [
    'billing_name', 'billing_address', 'billing_entity', 'billing_gst',
    'billing_email', 'billing_phone', 'billing_same_name', 'billing_same_address'
  ];
  var BILLING_ENTITY_OPTIONS = ['Registered', 'Not registered'];

  function nonEmpty(v) { return v != null && String(v).trim() !== ''; }
  function bEsc(s) {
    return (s == null ? '' : String(s)).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  // The customer's registered address, as one line, from the NAP fields.
  function composeAddress(p) {
    p = p || {};
    var street = [p.address_line_1, p.address_line_2].filter(nonEmpty).map(function (x) { return String(x).trim(); }).join(', ');
    var tail = [p.town, p.state].filter(nonEmpty).map(function (x) { return String(x).trim(); }).join(', ');
    var pin = nonEmpty(p.pincode) ? String(p.pincode).trim() : '';
    var out = [street, tail].filter(Boolean).join(', ');
    return (out + (pin ? (out ? ' - ' : '') + pin : '')).trim();
  }

  function sameBox(id, checked, label) {
    return '<label style="display:flex;flex-direction:row;align-items:center;gap:6px;margin-top:6px;font-size:12px;color:#6b7280;">' +
      '<input type="checkbox" id="' + id + '"' + (checked ? ' checked' : '') + ' style="width:auto;margin:0;"> ' + label + '</label>';
  }

  // HTML for the form body (no save button - each page adds its own).
  function billingFormHtml(profile, companyName) {
    profile = profile || {};
    var sameName = profile.billing_same_name !== 'no';
    var sameAddr = profile.billing_same_address !== 'no';
    var name = sameName ? (companyName || profile.billing_name || '') : (profile.billing_name || '');
    var addr = sameAddr ? (composeAddress(profile) || profile.billing_address || '') : (profile.billing_address || '');
    var entity = profile.billing_entity || '';
    var opts = '<option value="">— select —</option>' + BILLING_ENTITY_OPTIONS.map(function (o) {
      return '<option value="' + o + '"' + (entity === o ? ' selected' : '') + '>' + o + '</option>';
    }).join('');
    return '<div class="profile-grid">' +
      '<div class="profile-field"><span>Billing Name</span><input id="bill_name" value="' + bEsc(name) + '"' + (sameName ? ' disabled' : '') + '>' +
      sameBox('bill_same_name', sameName, 'Same as company name') + '</div>' +
      '<div class="profile-field wide"><span>Billing Address</span><textarea id="bill_address" rows="3"' + (sameAddr ? ' disabled' : '') + '>' + bEsc(addr) + '</textarea>' +
      sameBox('bill_same_address', sameAddr, 'Same as registered address') + '</div>' +
      '<div class="profile-field"><span>Entity</span><select id="bill_entity">' + opts + '</select></div>' +
      '<div class="profile-field"><span>GST Number</span><input id="bill_gst" value="' + bEsc(profile.billing_gst || '') + '" placeholder="15-character GSTIN"' + (entity === 'Not registered' ? ' disabled' : '') + '></div>' +
      '<div class="profile-field"><span>Billing Email</span><input id="bill_email" type="email" value="' + bEsc(profile.billing_email || '') + '"></div>' +
      '<div class="profile-field"><span>Billing Phone</span><input id="bill_phone" value="' + bEsc(profile.billing_phone || '') + '"></div>' +
      '</div>';
  }

  // ctx = { companyName: string, getAddress: function () -> string }
  function wireBilling(root, ctx) {
    function q(id) { return root.querySelector('#' + id); }
    function sync() {
      var sn = q('bill_same_name'), sa = q('bill_same_address'), en = q('bill_entity'), gst = q('bill_gst');
      if (sn.checked) { q('bill_name').value = ctx.companyName || ''; }
      q('bill_name').disabled = sn.checked;
      if (sa.checked) { q('bill_address').value = ctx.getAddress() || ''; }
      q('bill_address').disabled = sa.checked;
      if (en.value === 'Not registered') { gst.value = ''; }
      gst.disabled = en.value === 'Not registered';
    }
    ['bill_same_name', 'bill_same_address'].forEach(function (id) { q(id).addEventListener('change', sync); });
    q('bill_entity').addEventListener('change', sync);
    sync();
  }

  // Returns { values, error }. Nothing is mandatory; filled values are format-checked.
  function collectBilling(root, ctx) {
    function v(id) { var el = root.querySelector('#' + id); return el ? el.value.trim() : ''; }
    function c(id) { var el = root.querySelector('#' + id); return !!(el && el.checked); }
    var sameName = c('bill_same_name'), sameAddr = c('bill_same_address');
    var entity = v('bill_entity');
    var values = {
      billing_name: sameName ? (ctx.companyName || '') : v('bill_name'),
      billing_address: sameAddr ? (ctx.getAddress() || '') : v('bill_address'),
      billing_entity: entity,
      billing_gst: entity === 'Not registered' ? '' : v('bill_gst').toUpperCase(),
      billing_email: v('bill_email'),
      billing_phone: v('bill_phone'),
      billing_same_name: sameName ? 'yes' : 'no',
      billing_same_address: sameAddr ? 'yes' : 'no'
    };
    var error = null;
    if (values.billing_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.billing_email)) error = 'Enter a valid billing email address.';
    else if (values.billing_gst && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(values.billing_gst)) error = 'GST number should be a 15-character GSTIN (e.g. 29ABCDE1234F1Z5).';
    else if (values.billing_phone && !/^\+?[0-9][0-9\s\-()]{6,18}$/.test(values.billing_phone)) error = 'Enter a valid phone number.';
    return { values: values, error: error };
  }

  // Predefined-directory dropdowns (Industry > Business Domain, Sector, Primary Business
  // Category, Business Model) with a "+ Add new..." escape hatch. Runs AFTER a form is
  // rendered: each plain text input[data-key] is kept as the source of truth (so save /
  // count / collect code is untouched) and gets a <select> in front of it. Choosing
  // "+ Add new..." reveals the input for a typed value. No-op if taxonomy.js is missing.
  var NEW_VALUE = '__new__';
  function wireTaxonomy(rootEl) {
    var T = window.OpeninkTaxonomy;
    if (!T || !rootEl) return;
    var industries = {}, industryNames = [];
    T.industries.forEach(function (i) { industries[i.name] = i.domains; industryNames.push(i.name); });
    var fields = {
      industry: function () { return industryNames; },
      // Industry chosen -> only its domains. No industry yet -> every domain (grouped by industry in the list).
      business_domain: function () {
        var ind = valueOf('industry');
        if (industries[ind]) return industries[ind];
        var all = [];
        industryNames.forEach(function (n) { industries[n].forEach(function (d) { all.push(d); }); });
        return all;
      },
      entity_type: function () { return T.entityTypes || []; },
      sector: function () { return T.sectors; },
      primary_business_category: function () { return T.categories; },
      business_model: function () { return T.businessModels; }
    };
    function inputFor(key) { return rootEl.querySelector('input[data-key="' + key + '"]'); }
    function valueOf(key) { var el = inputFor(key); return el ? el.value : ''; }
    var selects = {};
    function build(key, keepValue) {
      var input = inputFor(key);
      if (!input) return;
      var sel = selects[key];
      if (!sel) {
        sel = document.createElement('select');
        sel.className = 'tax-select';
        input.parentNode.insertBefore(sel, input);
        selects[key] = sel;
        sel.addEventListener('change', function () {
          if (sel.value === NEW_VALUE) {
            input.style.display = '';
            input.value = '';
            input.placeholder = 'Type the new value';
            input.focus();
          } else {
            input.style.display = 'none';
            input.value = sel.value;
          }
          input.dispatchEvent(new Event('input', { bubbles: true }));
          // Picking a domain while Industry is still blank fills in that domain's Industry.
          if (key === 'business_domain' && sel.value && sel.value !== NEW_VALUE && !valueOf('industry')) {
            var parentInd = sel.options[sel.selectedIndex].getAttribute('data-ind');
            if (parentInd && inputFor('industry')) {
              inputFor('industry').value = parentInd;
              inputFor('industry').dispatchEvent(new Event('input', { bubbles: true }));
              build('industry', true);
              build('business_domain', true);
            }
          }
          if (key === 'industry') { var bd = inputFor('business_domain'); if (bd && !isNA(bd.value)) { bd.value = ''; build('business_domain', false); } }
        });
      }
      var options = fields[key]();
      var current = keepValue ? input.value : '';
      var html = '<option value="">— Select —</option>';
      function esc(v) { return String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
      if (key === 'business_domain' && !industries[valueOf('industry')]) {
        industryNames.forEach(function (n) {
          html += '<optgroup label="' + esc(n) + '">';
          industries[n].forEach(function (d) { html += '<option value="' + esc(d) + '" data-ind="' + esc(n) + '">' + esc(d) + '</option>'; });
          html += '</optgroup>';
        });
      } else {
        options.forEach(function (o) { html += '<option value="' + esc(o) + '">' + esc(o) + '</option>'; });
      }
      html += '<option value="' + NEW_VALUE + '">+ Add new…</option>';
      sel.innerHTML = html;
      if (current && options.indexOf(current) !== -1) { sel.value = current; input.style.display = 'none'; }
      else if (current) { sel.value = NEW_VALUE; input.style.display = ''; input.placeholder = 'Type the new value'; }
      else { sel.value = ''; input.style.display = 'none'; input.value = ''; }
    }
    build('industry', true);
    build('business_domain', true);
    build('entity_type', true);
    build('sector', true);
    build('primary_business_category', true);
    build('business_model', true);
    syncNA(rootEl);
  }

  // "Save this section" turns into "Saved ✓" once the section is saved, and goes back to its normal label as soon as a field in it changes.
  function markSaved(btn) {
    if (!btn) return;
    if (!btn.getAttribute('data-label')) btn.setAttribute('data-label', btn.textContent);
    btn.textContent = 'Saved \u2713';
    btn.classList.add('saved');
  }
  function markDirty(btn) {
    if (!btn || !btn.classList.contains('saved')) return;
    btn.textContent = btn.getAttribute('data-label') || 'Save this section';
    btn.classList.remove('saved');
  }
  // rootEl: the form holding .profile-group blocks, each with one .group-save-btn.
  function watchSaved(rootEl) {
    if (!rootEl) return;
    var fn = function (ev) {
      var g = ev.target && ev.target.closest && ev.target.closest('.profile-group');
      if (g) markDirty(g.querySelector('.group-save-btn'));
    };
    rootEl.addEventListener('input', fn);
    rootEl.addEventListener('change', fn);
  }
  (function () {
    if (typeof document === 'undefined' || document.getElementById('pf-saved-css')) return;
    var st = document.createElement('style'); st.id = 'pf-saved-css';
    st.textContent = '.group-save-btn.saved,button.saved{background:#16a34a!important;border-color:#16a34a!important;color:#fff!important}';
    document.head.appendChild(st);
  })();

  return {
    wireTaxonomy: wireTaxonomy,
    setLogoUploader: function (fn) { api.logoUploader = fn; },
    syncNA: syncNA,
    isNA: isNA,
    LEGAL_KEYS: LEGAL_KEYS,
    chunkProfile: chunkProfile,
    BILLING_KEYS: BILLING_KEYS,
    composeAddress: composeAddress,
    billingFormHtml: billingFormHtml,
    wireBilling: wireBilling,
    collectBilling: collectBilling,
    ARRAY_PROFILE_FIELDS: ARRAY_PROFILE_FIELDS,
    LONGTEXT_PROFILE_FIELDS: LONGTEXT_PROFILE_FIELDS,
    PROFILE_FIELD_GROUPS: PROFILE_FIELD_GROUPS,
    groups: groups,
    setMode: setMode,
    isLight: isLight,
    LIGHT_KEYS: LIGHT_KEYS,
    SETTINGS_FIELD_GROUPS: SETTINGS_FIELD_GROUPS,
    markSaved: markSaved,
    watchDirty: markDirty,
    watchSaved: watchSaved,
    MANDATORY_KEYS: MANDATORY_KEYS,
    API_REQUIRED_KEYS: API_REQUIRED_KEYS,
    isMandatory: isMandatory,
    reqMark: reqMark,
    controlHtml: controlHtml,
    validate: validate,
    collectAll: collectAll,
    highlight: highlight,
    summary: summary
  };
})();
