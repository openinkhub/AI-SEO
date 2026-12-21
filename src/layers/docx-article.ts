import * as mammoth from 'mammoth';

// Word (.docx) article -> clean HTML, and the placement of the links the Guest Post sheet plans (anchor text -> target URL, outbound link,
// source link, FAQ). Pure functions: no database, no network. Fixed rules only, no AI.

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const attr = (s: string) => esc(s);
const SAFE_HREF = /^(https?:\/\/|mailto:)/i;

export interface DocxImage { buffer: Buffer; contentType: string; ext: string; alt: string }
export interface DocxResult { html: string; title: string | null; messages: string[]; image: DocxImage | null; imageNote: string | null }

const IMG_TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

// Reads the Word file. Images are not kept in the article text: the FIRST usable picture (png, jpg, gif, webp, up to 5 MB) is returned
// separately as the featured image. The first Heading 1 becomes the title, any other
// Heading 1 becomes Heading 2 (the post title is the only H1), and only http(s)/mailto links survive.
export async function docxToHtml(buf: Buffer): Promise<DocxResult> {
  let image: DocxImage | null = null; let imageNote: string | null = null; let seen = 0;
  const r = await (mammoth as any).convertToHtml({ buffer: buf }, {
    convertImage: (mammoth as any).images.imgElement(async (img: any) => {
      seen++;
      if (!image) {
        const ct = String(img.contentType || '').toLowerCase(); const ext = IMG_TYPES[ct];
        if (!ext) imageNote = `A picture in the Word file is in an unsupported format (${ct || 'unknown'}). Use PNG or JPG.`;
        else {
          const b: Buffer = await img.read();
          if (b.length > MAX_IMAGE_BYTES) imageNote = 'The picture in the Word file is larger than 5 MB. Use a smaller picture.';
          else if (b.length < 1000) imageNote = 'The picture in the Word file is too small to be a featured image.';
          else { image = { buffer: b, contentType: ct === 'image/jpg' ? 'image/jpeg' : ct, ext, alt: String(img.altText || '').slice(0, 200) }; imageNote = null; }
        }
      }
      return { src: '' };
    }),
  });
  let html: string = r.value || '';
  html = html.replace(/<img\b[^>]*>/gi, '');
  html = html.replace(/<a\b[^>]*\bid="[^"]*"[^>]*>\s*<\/a>/gi, '');
  html = html.replace(/<a\b([^>]*)>/gi, (_m, a: string) => {
    const h = /href="([^"]*)"/i.exec(a);
    return h && SAFE_HREF.test(h[1].replace(/&amp;/g, '&')) ? `<a href="${h[1]}">` : '<a>';
  }).replace(/<a>([\s\S]*?)<\/a>/gi, '$1');
  let title: string | null = null;
  html = html.replace(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi, (_m, inner: string) => {
    if (title === null) { title = plain(inner); return ''; }
    return `<h2>${inner}</h2>`;
  });
  html = html.replace(/<p>\s*<\/p>/gi, '').trim();
  return { html, title, image, imageNote: seen ? imageNote : null, messages: (r.messages || []).filter((m: any) => m.type === 'error').map((m: any) => String(m.message)) };
}

// One line per block. The Word conversion gives the whole article on a single line with no blank line between paragraphs; a screener that
// splits the text into paragraphs by line breaks then sees one huge paragraph. A blank line after every paragraph/heading/list fixes that.
export function spaceBlocks(html: string): string {
  return html.replace(/\s*\n\s*/g, ' ').replace(/<\/(p|h[1-6]|ul|ol|blockquote)>\s*/gi, '</$1>\n\n').replace(/<\/li>\s*/gi, '</li>\n').replace(/<(ul|ol)>\s*/gi, '<$1>\n').trim();
}

export const plain = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
const norm = (u: string) => u.trim().toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/[#?].*$/, '').replace(/\/+$/, '');
const hostOf = (u: string) => u.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split(/[/?#]/)[0];

export function hasLinkTo(html: string, url: string): boolean {
  const n = norm(url);
  const re = /<a\b[^>]*href="([^"]*)"/gi; let m: RegExpExecArray | null;
  while ((m = re.exec(html))) if (norm(m[1].replace(/&amp;/g, '&')) === n) return true;
  return false;
}
export function countLinksTo(html: string, url: string): number {
  const n = norm(url); let c = 0;
  const re = /<a\b[^>]*href="([^"]*)"/gi; let m: RegExpExecArray | null;
  while ((m = re.exec(html))) if (norm(m[1].replace(/&amp;/g, '&')) === n) c++;
  return c;
}

// Wraps the first whole occurrence of `text` (case-insensitive, outside existing links) in a link. Returns null when the text is not there.
export function linkFirst(html: string, text: string, url: string, nofollow = false): { html: string; wordsBefore: number } | null {
  const needle = esc(text.trim()).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  if (!needle) return null;
  const re = new RegExp(`(^|[^\\p{L}\\p{N}])(${needle})(?![\\p{L}\\p{N}])`, 'iu');
  const parts = html.split(/(<[^>]+>)/);
  let inA = 0; let words = 0;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.startsWith('<')) {
      if (/^<a\b/i.test(p)) inA++; else if (/^<\/a>/i.test(p)) inA = Math.max(0, inA - 1);
      continue;
    }
    if (!inA) {
      const m = re.exec(p);
      if (m) {
        const at = m.index + m[1].length;
        const link = `<a href="${attr(url)}"${nofollow ? ' rel="nofollow"' : ''}>${m[2]}</a>`;
        parts[i] = p.slice(0, at) + link + p.slice(at + m[2].length);
        words += plain(p.slice(0, at)).split(/\s+/).filter(Boolean).length;
        return { html: parts.join(''), wordsBefore: words };
      }
    }
    words += plain(p).split(/\s+/).filter(Boolean).length;
  }
  return null;
}

export interface SheetPlan {
  anchorText?: string; targetUrl?: string; nofollow?: boolean; placement?: string;
  page2Url?: string; anchor2?: string;
  outboundUrl?: string; outboundAnchor?: string;
  sourceUrl?: string; sourceName?: string;
  faq?: { q: string; a: string }[];
}
export interface Assembled { html: string; problems: string[]; warnings: string[] }

// Puts the planned links and the FAQ into the article. Problems block saving the article; warnings are only shown.
export function assemble(body: string, plan: SheetPlan): Assembled {
  const problems: string[] = []; const warnings: string[] = [];
  let html = body;
  const target = (plan.targetUrl || '').trim();
  const anchor = (plan.anchorText || '').trim();
  if (!target) problems.push('Target Web URL is missing (check Primary # on the Blog Master sheet).');
  else if (hasLinkTo(html, target)) {
    const n = countLinksTo(html, target);
    if (n > 1) warnings.push(`The article links to the target URL ${n} times (one is enough).`);
  } else if (!anchor) problems.push('Anchor Text is missing on the Link Plan sheet.');
  else {
    const r = linkFirst(html, anchor, target, !!plan.nofollow);
    if (!r) problems.push(`Anchor text "${anchor}" was not found in the Word file. Write it into the article, or change the Anchor Text on the Link Plan sheet.`);
    else {
      html = r.html;
      if (/first 100/i.test(plan.placement || '') && r.wordsBefore > 100) warnings.push(`Placement is “First 100 words” but the anchor text appears after word ${r.wordsBefore}.`);
    }
  }
  // The guest sites accept at most 1 link to the customer's target page and 1 external editorial link, so a second target page is never linked.
  if ((plan.page2Url || '').trim() && (plan.anchor2 || '').trim()) warnings.push('A second target page is not linked: the guest sites allow only 1 target page link per article.');
  const extra: string[] = [];
  const ob = (plan.outboundUrl || '').trim();
  const src = (plan.sourceUrl || '').trim();
  const srcName = (plan.sourceName || '').trim();
  const obOk = !!ob && /^https?:\/\/\S+$/i.test(ob);
  if (ob) {
    if (!obOk) warnings.push('Outbound Link URL is not a valid http(s) address, so it was left out.');
    else if (!hasLinkTo(html, ob)) {
      const oa = (plan.outboundAnchor || '').trim();
      const r = oa ? linkFirst(html, oa, ob, false) : null;
      if (r) html = r.html; else extra.push(`<p>Further reading: <a href="${attr(ob)}">${esc(oa || hostOf(ob))}</a></p>`);
    }
  } else warnings.push('No outbound link planned (Link Plan sheet).');
  // The source is the single external link when there is no outbound link; otherwise it is named in plain text (a second external link would be rejected).
  if (src) {
    if (!/^https?:\/\/\S+$/i.test(src)) warnings.push('Preferred Source Link is not a valid http(s) address, so it was left out.');
    else if (!obOk) {
      if (!hasLinkTo(html, src)) extra.push(`<p>Source: <a href="${attr(src)}">${esc(srcName || hostOf(src))}</a></p>`);
    } else if (!hasLinkTo(html, src) && srcName && !plain(html).toLowerCase().includes(srcName.toLowerCase())) extra.push(`<p>Source: ${esc(srcName)}</p>`);
  } else if (srcName && !plain(html).toLowerCase().includes(srcName.toLowerCase())) extra.push(`<p>Source: ${esc(srcName)}</p>`);
  html += extra.join('');
  // Link audit: the guest sites reject more than 1 target page link or more than 1 external link.
  const th = target ? hostOf(target).toLowerCase() : '';
  const hrefs = [...html.matchAll(/<a\b[^>]*href="([^"]*)"/gi)].map((m) => m[1].replace(/&amp;/g, '&'));
  const toTarget = hrefs.filter((u) => /^https?:/i.test(u) && th && hostOf(u).toLowerCase() === th).length;
  const toOthers = hrefs.filter((u) => /^https?:/i.test(u) && !(th && hostOf(u).toLowerCase() === th)).length;
  if (toTarget > 1) problems.push(`The article links to the customer's website ${toTarget} times. The guest sites allow only 1 target page link: keep one and remove the others in Word.`);
  if (toOthers > 1) problems.push(`The article has ${toOthers} external links. The guest sites allow only 1 external editorial link: keep one and remove the others in Word.`);
  const faq = (plan.faq || []).filter((f) => f.q && f.a);
  if (faq.length < 5) warnings.push(`FAQ has ${faq.length} of 5 answered questions.`);
  if (faq.length && !/<h[2-3][^>]*>[^<]*(faq|frequently asked)/i.test(html)) {
    html += '<h2>Frequently Asked Questions</h2>' + faq.map((f) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join('');
  }
  return { html: spaceBlocks(html), problems, warnings };
}
