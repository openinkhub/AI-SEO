import { countWords, htmlToText, sanitizeBlogHtml } from '../layers/blog-html';
import { WebsiteKind } from './website-post.entity';

export const KINDS: WebsiteKind[] = ['article', 'guest-post', 'business-profile'];
// The same topics and authors the website knows (tools/engine-content.mjs in the website repository).
export const TOPICS: Record<string, string> = { 'seo-services': 'SEO', aeo: 'AEO', geo: 'GEO', aio: 'AIO', gmb: 'GMB', backlinks: 'Backlinks', 'website-development': 'Website Development', 'whatsapp-automation': 'WhatsApp Automation', articles: 'AI Tools' };
export const AUTHORS = ['Hiten Neotia', 'Tanya Raj'];
export const REVIEWER = 'Tanya Raj';

const LIMITS: Record<string, number> = { title: 110, description: 160, keyphrase: 80, topic: 40, author: 60, imageAlt: 140, writerName: 60, writerSite: 60, writerUrl: 300, writerBio: 400,
  bizName: 90, activity: 80, city: 50, state: 50, address: 200, phone: 24, email: 120, website: 300, hours: 120, services: 1500 };
const TICKS = ['paid', 'reviewed', 'agreed'];
export type Fields = Record<string, any>;

export function cleanFields(raw: any): Fields {
  const out: Fields = {};
  for (const [k, max] of Object.entries(LIMITS)) out[k] = String(raw?.[k] ?? '').replace(k === 'services' ? /[\u0000-\u0009\u000b-\u001f\u007f<>]+/g : /[\u0000-\u001f\u007f<>]+/g, ' ').trim().slice(0, max);
  for (const k of TICKS) out[k] = raw?.[k] === true;
  out.html = sanitizeBlogHtml(String(raw?.html ?? '').slice(0, 400000)).replace(/<img\b[^>]*>/gi, '');
  return out;
}

export const slugOf = (s: unknown): string => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/, '');
const isUrl = (v: string) => { try { const u = new URL(v); return /^https?:$/.test(u.protocol) && u.hostname.includes('.'); } catch { return false; } };
export const addressOf = (kind: WebsiteKind, slug: string) => `https://openinkhub.io/${kind === 'business-profile' ? 'business-profiles/' : ''}${slug}/`;

// Everything that still stops this item from going live, in plain words.
export function problemsOf(kind: WebsiteKind, f: Fields, hasImage: boolean): string[] {
  const p: string[] = [], profile = kind === 'business-profile', guest = kind === 'guest-post', words = countWords(f.html);
  if (f.title.length < 20 || f.title.length > 65) p.push(`The title should have 20 to 65 letters (now ${f.title.length}).`);
  if (f.description.length < 70 || f.description.length > 155) p.push(`The short description should have 70 to 155 letters (now ${f.description.length}).`);
  if (!f.keyphrase) p.push('Add the main search phrase.');
  const least = profile ? 120 : 800;
  if (words < least) p.push(`The text needs at least ${least} words (now ${words}).`);
  if (!profile && (f.html.match(/<h2[\s>]/gi) || []).length < 3) p.push('Use at least 3 headings (H2) in the text.');
  if (!profile && !TOPICS[f.topic]) p.push('Choose the topic.');
  if (kind === 'article' && !AUTHORS.includes(f.author)) p.push('Choose who wrote the article.');
  if (guest) {
    if (!f.writerName) p.push('Add the name of the guest writer.');
    if (f.writerUrl && !isUrl(f.writerUrl)) p.push('The writer’s website must start with https://.');
    if (!f.agreed) p.push('Tick that the writer agreed to this being published.');
  }
  if (profile) {
    if (!f.bizName) p.push('Add the business name.');
    if (!f.activity) p.push('Add what the business does.');
    if (!f.city) p.push('Add the city.');
    if (!f.phone && !f.website && !f.email) p.push('Add a phone number, a website or an email address.');
    if (f.phone && !/^\+?\d{8,15}$/.test(f.phone.replace(/[\s().-]/g, ''))) p.push('The phone number does not look right.');
    if (f.website && !isUrl(f.website)) p.push('The website must start with https://.');
    if (f.email && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(f.email)) p.push('The email address does not look right.');
    if (!f.agreed) p.push('Tick that the owner agreed to these details being public.');
  }
  if (hasImage && f.imageAlt.length < 5) p.push('Say in a few words what the picture shows.');
  let external = 0;
  for (const m of f.html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = (/href="([^"]*)"/i.exec(m[1]) || [])[1] || '', label = htmlToText(m[2]);
    if (!/^(https?:\/\/|\/(?!\/))/i.test(href)) p.push(`The link “${label || href}” needs a full address (https://…).`);
    else if (!label || /^(click here|here|read more|learn more|more|link)$/i.test(label) || /^https?:\/\//i.test(label)) p.push(`Give the link to ${href.slice(0, 60)} words that say where it goes.`);
    if (/^https?:/i.test(href) && !/^https?:\/\/(www\.)?openinkhub\.io(\/|$)/i.test(href)) external++;
  }
  const max = guest ? 3 : profile ? 2 : 20;
  if (external > max) p.push(`At most ${max} links to other websites (now ${external}).`);
  return p;
}

// The file the website reads.
export function siteFile(kind: WebsiteKind, f: Fields, hasImage: boolean, date: string, modified: string): Buffer {
  const own = kind === 'article';
  const j: any = { kind, title: f.title, description: f.description, keyphrase: f.keyphrase, date, modified, reviewed: f.reviewed, html: f.html, ...(hasImage ? { image: true, image_alt: f.imageAlt } : {}) };
  if (kind !== 'business-profile') j.topic = f.topic;
  if (own) j.author = f.author; else j.paid = f.paid;
  if (kind === 'guest-post') j.writer = { name: f.writerName, site: f.writerSite, url: f.writerUrl, bio: f.writerBio };
  if (kind === 'business-profile') j.business = { name: f.bizName, activity: f.activity, city: f.city, state: f.state, address: f.address, phone: f.phone, email: f.email, website: f.website, hours: f.hours, services: String(f.services).split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 15) };
  return Buffer.from(JSON.stringify(j, null, 2) + '\n', 'utf8');
}
