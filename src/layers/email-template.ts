// Email Marketing templates. The footer is the Openink Hub website footer (openink-footer.html) rebuilt for mail programs: tables and inline styles
// only (no grid, CSS variables, SVG icons or floating button, which mail programs drop), the same texts, links and colours.
const C = { blue: '#046bd2', blueD: '#0352a3', blue50: '#eef5fd', teal: '#15ccc9', ink: '#0f1b2d', slate: '#475569', line: '#e2e8f0', dark: '#0a1424', mute: '#94a3b8' };
const FONT = "'Plus Jakarta Sans','Inter',Arial,Helvetica,sans-serif";
const esc = (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const LOGO = 'https://openinkhub.io/images/brand/openink-logo.png';
const SERVICES: [string, string][] = [
  ['AIO', 'https://openinkhub.io/artificial-intelligence-optimization/'], ['AEO', 'https://openinkhub.io/best-answer-engine-optimization-services/'],
  ['GEO', 'https://openinkhub.io/generative-engine-optimization/'], ['GMB', 'https://openinkhub.io/google-my-business/'], ['Audit Report', 'https://openinkhub.io/report/'],
  ['AI Blogs & Articles', 'https://openinkhub.io/ai-blog-article-writing/'], ['Backlinks', 'https://openinkhub.io/high-quality-backlinks/'],
];
const CITIES: [string, string][] = [
  ['Delhi', 'https://openinkhub.io/best-seo-agency-in-delhi/'], ['Kolkata', 'https://openinkhub.io/best-seo-agency-in-kolkata/'], ['Mumbai', 'https://openinkhub.io/best-seo-agency-in-mumbai/'],
  ['Chennai', 'https://openinkhub.io/best-seo-agency-in-chennai/'], ['Hyderabad', 'https://openinkhub.io/best-seo-agency-in-hyderabad/'], ['Bangalore', 'https://openinkhub.io/best-seo-agency-in-bangalore/'],
  ['All cities \u2192', 'https://openinkhub.io/category/seo-agency-by-city/'],
];
const RESOURCES: [string, string][] = [
  ['NexoraPress', 'https://nexorapress.blog/'], ['Primenarrative', 'https://primenarrative.blog/'], ['Startupstack', 'https://startupstack.blog/'], ['Beyondmetrics', 'https://beyondmetrics.blog/'],
  ['Nextreach', 'https://nextreach.blog/'], ['Growthscript', 'https://growthscript.blog/'], ['SignalLoom', 'https://signalloom.blog/'],
];
const LEGAL: [string, string][] = [
  ['About Us', 'https://openinkhub.io/best-expert-in-answer-engine-optimization/'], ['Contact Us', 'https://openinkhub.io/contact-us/'], ['Privacy', 'https://openinkhub.io/privacy-policy/'],
  ['Refunds & Cancellation', 'https://openinkhub.io/refund/'], ['Shipping & Delivery', 'https://openinkhub.io/shipping/'], ['Terms & Condition', 'https://openinkhub.io/terms/'],
  ['Disclaimer', 'https://openinkhub.io/disclaimer/'], ['Editorial Policy', 'https://openinkhub.io/editorial-policy/'], ['Cookies', 'https://openinkhub.io/cookie/'],
];
const SOCIAL: [string, string][] = [
  ['Instagram', 'https://www.instagram.com/openinkhub'], ['Facebook', 'https://www.facebook.com/openinkhub.io'], ['LinkedIn', 'https://www.linkedin.com/company/openinkhub/'], ['X', 'https://x.com/Openinkhub'],
];

const a = (href: string, text: string, o: { color?: string; bold?: boolean; underline?: boolean } = {}) => `<a href="${esc(href)}" style="color:${o.color || C.slate};text-decoration:${o.underline ? 'underline' : 'none'};${o.bold ? 'font-weight:600;' : ''}">${esc(text)}</a>`;

// Bulletproof button: a table cell with the colour, so it shows even when the mail program ignores padding on links.
function button(href: string, label: string, bg: string, color: string, border: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="display:inline-table;margin:0 10px 10px 0"><tr><td align="center" bgcolor="${bg}" style="background:${bg};border:1.5px solid ${border};border-radius:999px">` +
    `<a href="${esc(href)}" style="display:inline-block;padding:13px 22px;font-family:${FONT};font-size:15px;line-height:15px;font-weight:600;color:${color};text-decoration:none;border-radius:999px">${esc(label)}</a></td></tr></table>`;
}

function listCol(title: string, items: [string, string][]): string {
  return `<td class="lc" valign="top" width="22%" style="padding:0 10px 18px 0;font-family:${FONT}"><div style="font-size:15px;font-weight:700;color:${C.ink};margin:0 0 10px">${esc(title)}</div>` +
    items.map(([t, h]) => `<div style="font-size:14px;line-height:1.5;margin:0 0 5px">${a(h, t)}</div>`).join('') + '</td>';
}

/** The Openink Hub footer for mail: call-to-action band, about + contact + links, dark legal bar. Placed inside the 700 px wide mail table. */
export function footerHtml(): string {
  const cta =
    `<tr><td class="pad" bgcolor="${C.blue}" style="background:${C.blue};background-image:linear-gradient(120deg,${C.blue} 0%,#0758ad 55%,#0b7a78 130%);padding:40px 32px;font-family:${FONT}">` +
    `<div style="font-size:24px;line-height:1.25;font-weight:700;color:#ffffff;margin:0 0 8px">Ready to be found on Google <i style="color:#a7f3f0">and</i> in AI answers?</div>` +
    `<div style="font-size:15.5px;line-height:1.6;color:#dbeafe;margin:0 0 20px">Talk to the Openink Hub team about SEO, AEO, GEO, AIO and automation for your business.</div>` +
    button('https://portal.openinkhub.cloud/signup', 'Sign up for AI SEO \u2192', '#ffffff', C.blue, '#ffffff') +
    button('https://calendly.com/openinkhub/30min/', 'Schedule a Free Demo', C.blue, '#ffffff', '#9cc7f1') +
    button('https://wa.me/917366904004', 'Chat on WhatsApp', C.blue, '#ffffff', '#9cc7f1') +
    '</td></tr>';

  const about =
    `<td class="about" valign="top" width="34%" style="padding:0 18px 18px 0;font-family:${FONT};font-size:14px;line-height:1.6;color:${C.slate}">` +
    `<a href="https://openinkhub.io/"><img src="${LOGO}" alt="Openink Hub logo" width="127" height="34" style="display:block;border:0;height:34px;width:127px"></a>` +
    '<p style="margin:10px 0">Our services include website development, SEO, AEO, AIO, GEO, and local and international SEO. Every solution is designed to save time, increase efficiency, and deliver measurable results.</p>' +
    `<div style="margin:0 0 6px">${a('https://www.google.com/maps?cid=15648998726756542630', '203, Liya Complex, Main Road, Ranchi, Jharkhand-834001')}</div>` +
    `<div style="margin:0 0 6px">${a('tel:+917366904004', '+91 7366 904004')}</div>` +
    `<div style="margin:0 0 6px">${a('mailto:info@openinkhub.io', 'info@openinkhub.io')}</div>` +
    `<div style="margin:12px 0 0;font-size:13.5px">${SOCIAL.map(([t, h]) => a(h, t, { color: C.blue, bold: true })).join(' &nbsp;\u00b7&nbsp; ')}</div></td>`;

  const body =
    `<tr><td class="pad" bgcolor="#ffffff" style="background:#ffffff;padding:30px 32px 10px;border-top:1px solid ${C.line}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>` +
    about + listCol('Services', SERVICES) + listCol('SEO by City', CITIES) + listCol('Useful Resources', RESOURCES) + '</tr></table></td></tr>';

  const bar =
    `<tr><td class="pad" bgcolor="${C.dark}" style="background:${C.dark};padding:20px 32px;font-family:${FONT};font-size:13px;line-height:1.7;color:${C.mute}">` +
    `<div style="margin:0 0 8px">\u00a9 2026 openink Hub. All rights reserved.</div>` +
    `<div style="margin:0 0 8px">${LEGAL.map(([t, h]) => a(h, t, { color: C.mute })).join(' \u00b7 ')}</div>` +
    `<div>${a('mailto:info@openinkhub.io?subject=Unsubscribe', 'Unsubscribe', { color: C.mute, underline: true })}</div></td></tr>`;

  return cta + body + bar;
}

function wrap(subject: string, preheader: string, inner: string): string {
  return `<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title>` +
    '<style>@media only screen and (max-width:720px){.w{width:100%!important}.pad{padding-left:18px!important;padding-right:18px!important}.about{display:block!important;width:100%!important;padding-right:0!important}.lc{display:inline-block!important;width:32%!important;box-sizing:border-box!important;padding-right:6px!important}}</style></head>' +
    `<body style="margin:0;padding:0;background:#f1f5f9"><div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#f1f5f9">${esc(preheader)}</div>` +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f1f5f9" style="background:#f1f5f9"><tr><td align="center" style="padding:16px 0">' +
    `<table role="presentation" class="w" width="700" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:700px;background:#ffffff">${inner}</table>` +
    '</td></tr></table></body></html>';
}

export interface MailTemplate { subject: string; preheader: string; html: string; text: string }

/** Startup template (copy by the owner, 2026-12-30): three short paragraphs and the live report link, then the Openink Hub footer. */
export interface ReportLink { label: string; title: string; url: string; host: string }
/**
 * The report links for the mail, exactly as the Email Marketing section heads them ("N. Label \u00b7 title" under "SEO audit and Google snapshot of each link"):
 * the title is the one the SEO audit read from the page, else the title of its Google snapshot, else the address.
 */
export function linksFromPicks(picks: any[]): ReportLink[] {
  return (picks || []).filter((p) => p && p.pick).map((p) => ({
    label: String(p.label || ''),
    title: String((p.audit && p.audit.title) || (p.snapshot && p.snapshot.found && p.snapshot.title) || p.pick.url || ''),
    url: String(p.pick.url),
    host: String(p.pick.host || ''),
  }));
}
export function startupTemplate(o: { reportUrl: string; links?: ReportLink[] }): MailTemplate {
  const subject = 'Be the startup Google and ChatGPT recommend';
  const preheader = 'Customers and investors search for you first. See how Openink Hub helps startups get found.';
  const p1 = 'When someone hears about your startup, they search for it first. Customers, partners and investors check Google, then ask ChatGPT, Gemini or Perplexity, and they decide based on what they find. A new company has no big brand to lean on, so whether you show up and what gets said about you can decide the deal.';
  const p2 = 'Openink Hub helps startups win that moment, without a large ad budget. We handle website development, SEO, AEO, GEO and AIO, local and international SEO, Google Business Profile, AI-written blogs and articles, and quality backlinks. Each service is built to save your team time and show measurable results.';
  const p3a = 'See how we work and report in our ';
  const p3b = 'live sample report';
  const p3c = ". It includes an SEO audit, a Google search snapshot, authority scores and page speed for links we've published.";
  const links = (o.links || []).filter((l) => l && /^https?:\/\//i.test(l.url)).slice(0, 5);
  const shown = (l: ReportLink) => { const t = (l.title || l.host || l.url).replace(/\s+/g, ' ').trim(); return t.length > 120 ? t.slice(0, 119).trimEnd() + '\u2026' : t; };
  const list = links.length
    ? `<p style="margin:0 0 8px;font-size:14px;font-weight:700;color:${C.ink}">The ${links.length} links in the report</p>` +
      links.map((l, i) => `<p style="margin:0 0 6px;font-size:14.5px;line-height:1.5;color:${C.slate}">${i + 1}. ${esc(l.label)} \u00b7 <a href="${esc(l.url)}" style="color:${C.blue};font-weight:600;text-decoration:underline">${esc(shown(l))}</a></p>`).join('') + '<div style="height:14px;line-height:14px;font-size:0">&nbsp;</div>'
    : '';
  const listText = links.length ? `The ${links.length} links in the report:\n` + links.map((l, i) => `${i + 1}. ${l.label} \u00b7 ${shown(l)} - ${l.url}`).join('\n') + '\n\n' : '';
  const head = `<tr><td class="pad" style="padding:22px 32px 6px;font-family:${FONT}"><a href="https://openinkhub.io/"><img src="${LOGO}" alt="Openink Hub" width="127" height="34" style="display:block;border:0;height:34px;width:127px"></a></td></tr>`;
  const main =
    `<tr><td class="pad" style="padding:18px 32px 26px;font-family:${FONT};font-size:16px;line-height:1.7;color:${C.slate}">` +
    `<p style="margin:0 0 14px;color:${C.ink}">Hi,</p>` +
    `<p style="margin:0 0 16px">${esc(p1)}</p>` +
    `<p style="margin:0 0 16px">${esc(p2)}</p>` +
    `<p style="margin:0 0 16px">${esc(p3a)}<a href="${esc(o.reportUrl)}" style="color:${C.blue};font-weight:600">${esc(p3b)}</a>${esc(p3c)}</p>` +
    list +
    button(o.reportUrl, 'Review the report', C.blue, '#ffffff', C.blue) +
    `<p style="margin:6px 0 0;font-size:13.5px;color:${C.slate}">If the button does not open, copy this link into your browser:<br><a href="${esc(o.reportUrl)}" style="color:${C.blue};word-break:break-all">${esc(o.reportUrl)}</a></p>` +
    `<p style="margin:22px 0 0">Warm regards,<br><b style="color:${C.ink}">Team Openink Hub Network</b></p></td></tr>`;
  const text = `Hi,\n\n${p1}\n\n${p2}\n\n${p3a}${p3b} (${o.reportUrl})${p3c}\n\n${listText}Review the report: ${o.reportUrl}\n(If the link does not open, copy it into your browser.)\n\nWarm regards,\nTeam Openink Hub Network\n\nOpenink Hub \u00b7 203, Liya Complex, Main Road, Ranchi, Jharkhand-834001 \u00b7 +91 7366 904004 \u00b7 info@openinkhub.io \u00b7 https://openinkhub.io/\nUnsubscribe: mailto:info@openinkhub.io?subject=Unsubscribe\n`;
  return { subject, preheader, html: wrap(subject, preheader, head + main + footerHtml()), text };
}
