import { ProfileInput } from '../website-publish/website-publish.service';
import { slugOf } from '../website-publish/website-rules';

// Layer 30 = 185 sites: the 184 network sites (network API) + openinkhub.io (direct call: a GitHub commit, like "Publish on openinkhub.io").
export const WEB_SITE = 'https://openinkhub.io';
export const WEB_NAME = 'openinkhub.io';
export const isWebSite = (u: unknown): boolean => /^(https?:\/\/)?(www\.)?openinkhub\.io\/?$/i.test(String(u ?? '').trim());

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const str = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
const cutAt = (s: string, max: number): string => {
  if (s.length <= max) return s;
  const c = s.slice(0, max), i = c.lastIndexOf(' ');
  return (i > max * 0.6 ? c.slice(0, i) : c).replace(/[\s,;:.\-–]+$/, '');
};

// The openinkhub.io page of the customer's Business Profile, built from the same data the 184 network sites get (the payload of
// buildBusiness). Nothing is invented: every sentence comes from the customer's own profile. Paid / reviewed attributes are never set.
export function websiteProfileOf(p: Record<string, any>): ProfileInput {
  const brand = str(p.brand_name) || str(p.business_name);
  const activity = cutAt(str(p.primary_category), 80);
  const city = str(p.city), state = str(p.state);
  const about = str(p.business_about), tagline = str(p.tagline), shortDesc = str(p.product_short_description);
  let title = cutAt(`${brand} - ${activity} in ${city}`, 65);
  if (title.length < 20) title = cutAt(`${title} Business Profile`, 65);
  let description = `${brand} - ${activity} in ${city}, ${state}.`;
  for (const extra of [tagline, shortDesc, about]) { if (description.length >= 70) break; if (extra) description += ' ' + extra; }
  description = cutAt(description, 155);
  const keys: string[] = Array.isArray(p.target_keywords) ? p.target_keywords.map(str).filter(Boolean) : [];
  const keyphrase = cutAt(keys[0] || `${activity} ${city}`, 80);
  const products: string[] = (Array.isArray(p.products_services) ? p.products_services : []).map((x: any) => str(x?.name)).filter(Boolean);
  const website = str(p.company_website);
  const qa: { question: string; answer: string }[] = Array.isArray(p.founder_qa) ? p.founder_qa : [];
  const html = [
    about && `<p>${esc(about)}</p>`,
    str(p.company_profile) && `<h2>About ${esc(brand)}</h2><p>${esc(str(p.company_profile))}</p>`,
    str(p.mission_statement) && `<p><strong>Mission:</strong> ${esc(str(p.mission_statement))}</p>`,
    products.length && `<h2>What ${esc(brand)} offers</h2><ul>${products.slice(0, 15).map((n) => `<li>${esc(n)}</li>`).join('')}</ul>`,
    shortDesc && `<p>${esc(shortDesc)}</p>`,
    str(p.brand_usp) && `<h2>Why choose ${esc(brand)}</h2><p>${esc(str(p.brand_usp).split(' | ').join('. ').replace(/\.\.+/g, '.'))}</p>`,
    qa.length && `<h2>Questions and answers with the founder</h2>${qa.filter((x) => x && str(x.answer)).map((x) => `<h3>${esc(str(x.question))}</h3><p>${esc(str(x.answer))}</p>`).join('')}`,
    website && `<p>Visit <a href="${esc(website)}">${esc(brand)}</a> for more.</p>`,
  ].filter(Boolean).join('\n');
  return {
    slug: slugOf(`${brand} ${city}`), title, description, keyphrase, html,
    bizName: brand, activity, city, state, address: str(p.registered_address), phone: str(p.business_phone), email: str(p.business_email), website,
    hours: '', services: products.slice(0, 15).join('\n'),
    agreed: p.content_responsibility === true, // the customer confirmed the accuracy of the business information (it is also required by the network call)
  };
}
