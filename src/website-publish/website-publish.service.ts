import { BadGatewayException, BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GlobalApisService } from '../customer-apis/global-apis.service';
import { commitSiteFiles, SiteFile } from './github-site';
import { addressOf, AUTHORS, cleanFields, KINDS, problemsOf, REVIEWER, siteFile, slugOf, TOPICS } from './website-rules';
import { WebsitePost } from './website-post.entity';

const MAX_IMAGE = 700 * 1024;
const istNow = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 19);

// The hosting edge refuses bodies with more than 10 values or raw HTML, so the form sends base64 JSON text in `data`.
function readBody(b: any): any {
  if (!b || typeof b.data !== 'string') throw new BadRequestException('Nothing was sent.');
  try { const j = JSON.parse(Buffer.from(b.data, 'base64').toString('utf8')); if (j && typeof j === 'object' && !Array.isArray(j)) return j; } catch { /* answered below */ }
  throw new BadRequestException('The form could not be read.');
}

// A guest post handed over by Layer 31 (International Guest Post 10): the same rules and the same GitHub commit as the admin page "Publish on openinkhub.io".
export interface GuestInput {
  slug?: string; existingUrl?: string | null; title: string; description: string; keyphrase: string; topic: string; html: string; imageAlt: string; image: string | null;
  writerName: string; writerSite: string; writerUrl: string; writerBio: string; paid: boolean; reviewed: boolean; agreed: boolean;
}

// A Business Profile handed over by Layer 30 (the 185th site): same rules and GitHub commit as the admin page. paid / reviewed are never set.
export interface ProfileInput {
  slug?: string; existingUrl?: string | null; title: string; description: string; keyphrase: string; html: string;
  bizName: string; activity: string; city: string; state: string; address: string; phone: string; email: string; website: string; hours: string; services: string; agreed: boolean;
}

@Injectable()
export class WebsitePublishService {
  private busy = new Set<string>();
  constructor(@InjectRepository(WebsitePost) private readonly repo: Repository<WebsitePost>, private readonly apis: GlobalApisService) {}

  private async token(): Promise<string> { return (await this.apis.getKeys())['website_github']?.apiKey || ''; }
  private async one(id: string) { const r = await this.repo.findOne({ where: { id } }); if (!r) throw new NotFoundException('That item does not exist.'); return r; }
  private row(r: WebsitePost) { return { id: r.id, kind: r.kind, slug: r.slug, title: r.title, status: r.status, changed: r.changed, address: addressOf(r.kind, r.slug), lastSent: r.lastSent, updatedAt: r.updatedAt }; }
  private full(r: WebsitePost) { const f = JSON.parse(r.fields); return { ...this.row(r), firstSent: r.firstSent, fields: f, image: r.image, problems: problemsOf(r.kind, f, !!r.image) }; }

  async list() {
    const rows = await this.repo.find({ select: ['id', 'kind', 'slug', 'title', 'status', 'changed', 'lastSent', 'updatedAt'], order: { updatedAt: 'DESC' }, take: 500 });
    return { ready: !!(await this.token()), topics: TOPICS, authors: AUTHORS, reviewer: REVIEWER, items: rows.map((r) => this.row(r)) };
  }
  async get(id: string) { return this.full(await this.one(id)); }

  async save(raw: any, userId: string) {
    const b = readBody(raw);
    const r = b.id ? await this.one(String(b.id)) : this.repo.create({ kind: b.kind, status: 'draft', image: null });
    if (!KINDS.includes(r.kind)) throw new BadRequestException('Choose what you want to publish.');
    const f = cleanFields(b.fields);
    if (!f.title) throw new BadRequestException('Add a title first.');
    // the address never changes once the page has been on the website
    if (!r.firstSent) {
      const slug = slugOf(b.slug || (r.kind === 'business-profile' ? `${f.bizName || f.title} ${f.city}` : f.title));
      if (slug.length < 3) throw new BadRequestException('The page address needs at least 3 letters.');
      const other = await this.repo.findOne({ where: { slug } });
      if (other && other.id !== r.id) throw new ConflictException('Another item already has this page address. Change the address.');
      r.slug = slug;
    }
    if (b.image === null) r.image = null;
    else if (typeof b.image === 'string') {
      const buf = Buffer.from(b.image, 'base64');
      if (buf.length > MAX_IMAGE) throw new BadRequestException('The picture is too large. Use a smaller one.');
      if (buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WEBP') throw new BadRequestException('The picture could not be read. Use a JPG, PNG or WebP picture.');
      r.image = buf.toString('base64');
    }
    r.title = f.title; r.fields = JSON.stringify(f); r.updatedBy = userId || ''; r.changed = !!r.firstSent && r.status !== 'draft';
    return this.full(await this.repo.save(r));
  }

  private async locked<T>(id: string, fn: () => Promise<T>): Promise<T> {
    if (this.busy.has(id)) throw new ConflictException('This item is being sent already.');
    this.busy.add(id);
    try { return await fn(); } finally { this.busy.delete(id); }
  }

  publish(id: string) {
    return this.locked(id, async () => {
      const r = await this.one(id), f = JSON.parse(r.fields), token = await this.token();
      const problems = problemsOf(r.kind, f, !!r.image);
      if (problems.length) throw new BadRequestException(problems);
      if (!token) throw new BadRequestException('The website is not connected yet. An administrator has to save the GitHub token in Global API Settings.');
      const twin = (await this.repo.find({ select: ['id', 'title', 'status'] })).find((x) => x.id !== r.id && x.status !== 'draft' && x.title.toLowerCase() === r.title.toLowerCase());
      if (twin) throw new ConflictException('Another item on the website has the same title. Change the title.');
      if (!r.firstSent) await this.mustBeFree(addressOf(r.kind, r.slug));
      const now = istNow(), first = r.firstSent || now, img = `static/images/engine/${r.slug}.webp`;
      const files: SiteFile[] = [{ path: `content/engine/${r.kind}/${r.slug}.json`, content: siteFile(r.kind, f, !!r.image, first, now) }, { path: img, content: r.image ? Buffer.from(r.image, 'base64') : null }];
      r.commit = await commitSiteFiles(token, files, `${r.firstSent ? 'Update' : 'Publish'} ${r.kind}: ${r.title}`);
      r.firstSent = first; r.lastSent = now; r.status = 'sent'; r.changed = false;
      return this.full(await this.repo.save(r));
    });
  }

  private guestFields(i: GuestInput) {
    return cleanFields({ title: i.title, description: i.description, keyphrase: i.keyphrase, topic: i.topic, html: i.html, imageAlt: i.imageAlt, writerName: i.writerName, writerSite: i.writerSite, writerUrl: i.writerUrl, writerBio: i.writerBio, paid: i.paid, reviewed: i.reviewed, agreed: i.agreed });
  }
  // What would still stop this guest post from going on the website (nothing is sent).
  guestProblems(i: GuestInput): string[] { return problemsOf('guest-post', this.guestFields(i), !!i.image); }

  // Saves the guest post as an item of the website list and sends it. The address never changes once the page has been sent: a second call updates it.
  async publishGuest(i: GuestInput, by: string): Promise<{ url: string; id: string }> {
    const f = this.guestFields(i);
    const problems = problemsOf('guest-post', f, !!i.image);
    if (problems.length) throw new BadRequestException(problems);
    const fromUrl = i.existingUrl ? (/^https:\/\/openinkhub\.io\/([a-z0-9-]+)\/?$/i.exec(i.existingUrl) || [])[1] || '' : '';
    const slug = fromUrl || slugOf(i.slug || f.title);
    if (slug.length < 3) throw new BadRequestException('The page address needs at least 3 letters.');
    let r = await this.repo.findOne({ where: { slug } });
    if (r && (r.kind !== 'guest-post' || (!fromUrl && r.status !== 'draft'))) throw new ConflictException('Another item already has this page address. Change the title or the slug.');
    if (!r) r = this.repo.create({ kind: 'guest-post', slug, status: 'draft', image: null });
    if (i.image) {
      const buf = Buffer.from(i.image, 'base64');
      if (buf.length > MAX_IMAGE || buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WEBP') throw new BadRequestException('The picture must be a WebP file under 700 KB.');
      r.image = i.image;
    } else if (!r.firstSent) r.image = null;
    r.title = f.title; r.fields = JSON.stringify(f); r.updatedBy = by || ''; r.changed = false;
    const saved = await this.repo.save(r);
    await this.publish(saved.id);
    return { url: addressOf('guest-post', slug), id: saved.id };
  }

  // Saves the Business Profile as an item of the website list and sends it; a second call for the same address updates it.
  async publishProfile(i: ProfileInput, by: string): Promise<{ url: string; id: string }> {
    const f = cleanFields({ ...i, paid: false, reviewed: false, imageAlt: '', topic: '' });
    const problems = problemsOf('business-profile', f, false);
    if (problems.length) throw new BadRequestException(problems);
    const fromUrl = i.existingUrl ? (/^https:\/\/openinkhub\.io\/business-profiles\/([a-z0-9-]+)\/?$/i.exec(i.existingUrl) || [])[1] || '' : '';
    const slug = fromUrl || slugOf(i.slug || `${f.bizName} ${f.city}`);
    if (slug.length < 3) throw new BadRequestException('The page address needs at least 3 letters.');
    let r = await this.repo.findOne({ where: { slug } });
    if (r && (r.kind !== 'business-profile' || (!fromUrl && r.status !== 'draft'))) throw new ConflictException('Another item already has this page address (same business name and city).');
    if (!r) r = this.repo.create({ kind: 'business-profile', slug, status: 'draft', image: null });
    r.title = f.title; r.fields = JSON.stringify(f); r.updatedBy = by || ''; r.changed = false;
    const saved = await this.repo.save(r);
    await this.publish(saved.id);
    return { url: addressOf('business-profile', slug), id: saved.id };
  }

  // A page or a redirect that already has this address must not be replaced.
  private async mustBeFree(url: string) {
    let s: number;
    try { s = (await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15000) })).status; } catch { throw new BadGatewayException('The website did not answer. Nothing was published. Try again in a minute.'); }
    if (s !== 404) throw new ConflictException('The website already uses this page address. Change the address.');
  }

  // Cloudflare needs a few minutes. The page carries the time of its version, so an old copy is not mistaken for the new one.
  async live(id: string) {
    const r = await this.one(id);
    if (r.status === 'sent') {
      try {
        const res = await fetch(`${addressOf(r.kind, r.slug)}?v=${encodeURIComponent(r.lastSent)}`, { signal: AbortSignal.timeout(15000) });
        if (res.ok && (await res.text()).includes(`<!--engine ${r.lastSent}-->`)) { await this.repo.update({ id, status: 'sent', lastSent: r.lastSent }, { status: 'live' }); r.status = 'live'; }
      } catch { /* not there yet */ }
    }
    return this.row(r);
  }

  takeDown(id: string) {
    return this.locked(id, async () => {
      const r = await this.one(id), token = await this.token();
      if (r.status === 'draft') throw new BadRequestException('This item is not on the website.');
      if (!token) throw new BadRequestException('The website is not connected. Save the GitHub token in Global API Settings.');
      r.commit = await commitSiteFiles(token, [{ path: `content/engine/${r.kind}/${r.slug}.json`, content: null }, { path: `static/images/engine/${r.slug}.webp`, content: null }], `Take down ${r.kind}: ${r.title}`);
      r.status = 'draft'; r.changed = false;
      return this.full(await this.repo.save(r));
    });
  }

  async remove(id: string) {
    const r = await this.one(id);
    if (r.status !== 'draft') throw new BadRequestException('Take the page off the website first.');
    await this.repo.delete({ id });
    return { deleted: true };
  }
}
