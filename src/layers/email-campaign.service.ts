import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes } from 'crypto';
import * as ExcelJS from 'exceljs';
import { Repository } from 'typeorm';
import { EmailService } from '../email/email.service';
import { EmailCampaign, EmailEvent, EmailSend } from './email-campaign.entity';
import { EmailContact } from './email-contact.entity';
import { EmailMarketingService } from './email-marketing.service';
import { EmailShareService } from './email-share.service';
import { MailTemplate, startupTemplate } from './email-template';

/** The address every "Send test mail" button mails (built in, owner's request 2026-12-30). */
export const TEST_MAIL_TO = 'ceo@epanipuricart.com';
const UNSUB_MAILTO = 'mailto:info@openinkhub.io?subject=Unsubscribe';
const EMAIL_RE = /^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const encodeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

export interface Snapshot { subject: string; preheader: string; html: string; text: string; links: string[] }

/** Freezes a template: every web link is numbered so that a click goes through the Engine first; the unsubscribe link becomes the unsubscribe page. */
export function freeze(t: MailTemplate): Snapshot {
  const links: string[] = [];
  const idxOf = (u: string) => { let i = links.indexOf(u); if (i < 0) { links.push(u); i = links.length - 1; } return i; };
  const html = t.html.replace(/href="([^"]+)"/g, (m, h: string) => {
    const u = decode(h);
    if (u === UNSUB_MAILTO) return 'href="{{U}}"';
    if (/^https?:\/\//i.test(u)) return `href="{{T}}/c/${idxOf(u)}"`;
    return m;
  });
  let text = t.text.split(UNSUB_MAILTO).join('{{U}}');
  [...links.entries()].sort((a, b) => b[1].length - a[1].length).forEach(([i, u]) => { text = text.split(u).join(`{{T}}/c/${i}`); });
  return { subject: t.subject, preheader: t.preheader, html, text, links };
}

/** The mail for one recipient: links and unsubscribe through the Engine, plus the tiny open-tracking image. */
export function renderTracked(s: Snapshot, token: string, base: string) {
  const T = `${base}/api/v1/t/${token}`;
  const fill = (x: string) => x.split('{{T}}').join(T).split('{{U}}').join(`${T}/u`);
  const pixel = `<img src="${T}/o.gif" width="1" height="1" alt="" style="display:block;border:0;width:1px;height:1px;opacity:0">`;
  return { subject: s.subject, html: fill(s.html).replace('</body>', () => pixel + '</body>'), text: fill(s.text), unsubscribeUrl: `${T}/u` };
}

/** A test copy: the real addresses, no tracking. */
export function renderPlain(s: Snapshot) {
  const fix = (x: string, esc: boolean) => x.replace(/\{\{T\}\}\/c\/(\d+)/g, (_m, i) => { const u = s.links[Number(i)] || ''; return esc ? encodeHtml(u) : u; }).split('{{U}}').join(esc ? encodeHtml(UNSUB_MAILTO) : UNSUB_MAILTO);
  return { subject: '[Test] ' + s.subject, html: fix(s.html, true), text: fix(s.text, false) };
}

@Injectable()
export class EmailCampaignService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EmailCampaignService.name);
  private timer: NodeJS.Timeout | null = null;
  private busy = false;

  constructor(
    @InjectRepository(EmailCampaign) private readonly camps: Repository<EmailCampaign>,
    @InjectRepository(EmailSend) private readonly sends: Repository<EmailSend>,
    @InjectRepository(EmailEvent) private readonly events: Repository<EmailEvent>,
    @InjectRepository(EmailContact) private readonly contacts: Repository<EmailContact>,
    private readonly share: EmailShareService,
    private readonly marketing: EmailMarketingService,
    private readonly mail: EmailService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit() { this.timer = setInterval(() => void this.tick(), 30000); this.timer.unref?.(); }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  base(): string { return String(this.config.get<string>('PUBLIC_BASE_URL') || 'https://app.openinkhub.cloud').replace(/\/+$/, ''); }

  // ---- campaigns ----
  private async get(id: number): Promise<EmailCampaign> {
    const c = await this.camps.findOne({ where: { id } });
    if (!c) throw new NotFoundException('Campaign not found');
    return c;
  }

  private eligible(c: EmailCampaign) {
    const qb = this.contacts.createQueryBuilder('c').where('c.category = :cat AND c.status = :act', { cat: c.category, act: 'active' });
    if (c.audience === 'company') qb.andWhere("c.mailbox = 'company'");
    qb.andWhere("NOT EXISTS (SELECT 1 FROM email_send s WHERE s.contactId = c.id AND s.status IN ('sent','queued'))");
    return qb.orderBy('c.id', 'ASC');
  }

  /** The Startup template as it is now: the live report link and the 5 current links of the report. */
  async template(): Promise<MailTemplate> {
    const reportUrl = this.base() + (await this.share.get()).path;
    const picks: any[] = (await this.marketing.urls()).picks || [];
    const links = picks.filter((p) => p.pick).map((p) => ({ label: String(p.label), title: String(p.pick.name || ''), url: String(p.pick.url), host: String(p.pick.host) }));
    return startupTemplate({ reportUrl, links });
  }

  private ist(d = new Date()) {
    const x = new Date(d.getTime() + 330 * 60000);
    return { day: x.getUTCDay(), min: x.getUTCHours() * 60 + x.getUTCMinutes(), startOfDay: new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()) - 330 * 60000) };
  }

  async stats(id: number) {
    const rows: { status: string; n: string }[] = await this.sends.createQueryBuilder('s').select('s.status', 'status').addSelect('COUNT(*)', 'n').where('s.campaignId = :id', { id }).groupBy('s.status').getRawMany();
    const by: Record<string, number> = {}; rows.forEach((r) => { by[r.status] = Number(r.n) || 0; });
    const agg = await this.sends.createQueryBuilder('s').select('SUM(s.opens > 0)', 'opened').addSelect('SUM(s.clicks > 0)', 'clicked').addSelect('SUM(s.unsubscribedAt IS NOT NULL)', 'unsub').where('s.campaignId = :id', { id }).getRawOne();
    const today = await this.sends.createQueryBuilder('s').where('s.campaignId = :id AND s.status = :st AND s.sentAt >= :since', { id, st: 'sent', since: this.ist().startOfDay }).getCount();
    const total = Object.values(by).reduce((a, b) => a + b, 0);
    return { total, queued: by.queued || 0, sent: by.sent || 0, bounced: by.bounced || 0, failed: by.failed || 0, skipped: by.skipped || 0, opened: Number(agg?.opened) || 0, clicked: Number(agg?.clicked) || 0, unsubscribed: Number(agg?.unsub) || 0, sentToday: today };
  }

  async list() {
    const all = await this.camps.find({ order: { id: 'DESC' } });
    const out = [] as any[];
    for (const c of all) out.push({ ...this.view(c), stats: await this.stats(c.id) });
    return { campaigns: out, rule: this.rule() };
  }

  private rule() { return { perMailboxPerDay: 100, windowStart: '09:00', windowEnd: '17:00', days: '1,2,3,4,5,6', senders: this.mail.senderAddresses() }; }

  private view(c: EmailCampaign) {
    return { id: c.id, name: c.name, category: c.category, audience: c.audience, status: c.status, perMailboxPerDay: c.perMailboxPerDay, windowStart: c.windowStart, windowEnd: c.windowEnd, days: c.days, lastError: c.lastError, startedAt: c.startedAt, finishedAt: c.finishedAt, createdAt: c.createdAt };
  }

  async create(b: { name?: string; audience?: string; perMailboxPerDay?: number; windowStart?: string; windowEnd?: string }) {
    const name = String(b?.name || '').trim().slice(0, 120);
    if (name.length < 3) throw new BadRequestException('Give the campaign a name (at least 3 characters).');
    const audience = b?.audience === 'all' ? 'all' : 'company';
    const per = Math.min(500, Math.max(10, Math.floor(Number(b?.perMailboxPerDay) || 100)));
    const ws = HHMM.test(String(b?.windowStart || '')) ? String(b.windowStart) : '09:00';
    const we = HHMM.test(String(b?.windowEnd || '')) ? String(b.windowEnd) : '17:00';
    if (ws >= we) throw new BadRequestException('The sending window must end after it starts.');
    const c = await this.camps.save(this.camps.create({ name, category: 'Startup', audience, status: 'draft', perMailboxPerDay: per, windowStart: ws, windowEnd: we, days: '1,2,3,4,5,6' }));
    return { ...this.view(c), eligible: await this.eligible(c).getCount() };
  }

  async detail(id: number, page = 1) {
    const c = await this.get(id);
    const size = 50;
    const qb = this.sends.createQueryBuilder('s').where('s.campaignId = :id', { id });
    const total = await qb.getCount();
    const pages = Math.max(1, Math.ceil(total / size));
    const p = Math.min(Math.max(1, Math.floor(page) || 1), pages);
    const items = await qb.orderBy('s.sentAt', 'DESC').addOrderBy('s.id', 'ASC').skip((p - 1) * size).take(size).getMany();
    const clicks: { url: string; clicks: string; people: string }[] = await this.events.createQueryBuilder('e').select('e.url', 'url').addSelect('COUNT(*)', 'clicks').addSelect('COUNT(DISTINCT e.sendId)', 'people').where("e.campaignId = :id AND e.type = 'click'", { id }).groupBy('e.url').orderBy('clicks', 'DESC').getRawMany();
    return {
      campaign: this.view(c), stats: await this.stats(id), rule: this.rule(), eligible: c.status === 'draft' ? await this.eligible(c).getCount() : null,
      page: p, pages, total,
      items: items.map((s) => ({ email: s.email, status: s.status, sender: s.sender, sentAt: s.sentAt, opens: s.opens, openedAt: s.openedAt, clicks: s.clicks, clickedAt: s.clickedAt, unsubscribedAt: s.unsubscribedAt, error: s.error })),
      linkClicks: clicks.map((x) => ({ url: x.url, clicks: Number(x.clicks) || 0, people: Number(x.people) || 0 })),
    };
  }

  /** Sends the category's template to the built-in test address, once from each mailbox (this also proves both logins work). No tracking, no recipient is touched. */
  async testTemplate(category: string, snap?: Snapshot) {
    if (String(category).toLowerCase() !== 'startup') throw new BadRequestException('Only the Startup template exists so far. Send me the Investor / Incubator copy and I will add it.');
    if (!this.mail.isConfigured()) throw new BadRequestException('The SMTP login is not configured.');
    const r = renderPlain(snap || freeze(await this.template()));
    const results: { sender: string; ok: boolean; error?: string }[] = [];
    for (const sender of this.mail.senderAddresses()) {
      const res = await this.mail.sendMarketing({ to: TEST_MAIL_TO, subject: r.subject, html: r.html, text: r.text, sender });
      results.push({ sender, ok: res.ok, error: res.ok ? undefined : String(res.error || '').slice(0, 200) });
    }
    return { to: TEST_MAIL_TO, results };
  }

  async test(id: number) {
    const c = await this.get(id);
    return this.testTemplate(c.category, c.snapshot ? (JSON.parse(c.snapshot) as Snapshot) : undefined);
  }

  async start(id: number) {
    const c = await this.get(id);
    if (c.status !== 'draft') throw new BadRequestException('This campaign has already been started.');
    if (!this.mail.isConfigured()) throw new BadRequestException('The SMTP login is not configured, so nothing can be sent.');
    const contacts = await this.eligible(c).getMany();
    if (!contacts.length) throw new BadRequestException('No active contact is left in this audience (all were mailed, unsubscribed or bounced).');
    c.snapshot = JSON.stringify(freeze(await this.template()));
    for (let i = 0; i < contacts.length; i += 500) {
      await this.sends.insert(contacts.slice(i, i + 500).map((k) => ({ campaignId: c.id, contactId: k.id, email: k.email, token: randomBytes(18).toString('base64url') })));
    }
    c.status = 'running'; c.startedAt = new Date(); c.lastError = null;
    await this.camps.save(c);
    return { ...this.view(c), queued: contacts.length };
  }

  async pause(id: number) { const c = await this.get(id); if (c.status === 'running') { c.status = 'paused'; await this.camps.save(c); } return this.view(c); }
  async resume(id: number) { const c = await this.get(id); if (c.status === 'paused') { c.status = 'running'; c.lastError = null; await this.camps.save(c); } return this.view(c); }

  // ---- the sending rule, run every 30 seconds ----
  private async tick() {
    if (this.busy) return;
    this.busy = true;
    try { for (const c of await this.camps.find({ where: { status: 'running' } })) await this.step(c); }
    catch (e) { this.logger.error(`Campaign tick failed: ${(e as Error).message}`); }
    finally { this.busy = false; }
  }

  private async step(c: EmailCampaign) {
    const now = this.ist();
    if (!c.days.split(',').map(Number).includes(now.day)) return;
    const [sh, sm] = c.windowStart.split(':').map(Number), [eh, em] = c.windowEnd.split(':').map(Number);
    const startMin = sh * 60 + sm, endMin = eh * 60 + em;
    if (now.min < startMin || now.min >= endMin) return;
    const senders = this.mail.senderAddresses();
    const gapMs = Math.max(20000, (((endMin - startMin) * 60000) / (c.perMailboxPerDay * senders.length)) * 0.85);
    const last = await this.sends.findOne({ where: { campaignId: c.id, status: 'sent' }, order: { sentAt: 'DESC' } });
    if (last?.sentAt && Date.now() - new Date(last.sentAt).getTime() < gapMs) return;
    // each mailbox has its own daily cap (counted over every campaign); the mailbox with fewer mails today goes next
    const rows: { sender: string; n: string }[] = await this.sends.createQueryBuilder('s').select('s.sender', 'sender').addSelect('COUNT(*)', 'n').where('s.status = :st AND s.sentAt >= :since', { st: 'sent', since: now.startOfDay }).groupBy('s.sender').getRawMany();
    const used = new Map(rows.map((r) => [r.sender, Number(r.n) || 0]));
    const open = senders.filter((s) => (used.get(s) || 0) < c.perMailboxPerDay).sort((a, b) => (used.get(a) || 0) - (used.get(b) || 0));
    if (!open.length) return;
    const next = await this.sends.createQueryBuilder('s').where('s.campaignId = :id AND s.status = :q AND (s.notBefore IS NULL OR s.notBefore <= :now)', { id: c.id, q: 'queued', now: new Date() }).orderBy('s.id', 'ASC').getOne();
    if (!next) {
      const left = await this.sends.count({ where: { campaignId: c.id, status: 'queued' } });
      if (!left) { c.status = 'done'; c.finishedAt = new Date(); await this.camps.save(c); this.logger.log(`Campaign "${c.name}" finished`); }
      return;
    }
    const contact = await this.contacts.findOne({ where: { id: next.contactId } });
    if (!contact || contact.status !== 'active') { next.status = 'skipped'; next.error = 'Contact is no longer active'; await this.sends.save(next); return; }
    const snap: Snapshot = JSON.parse(c.snapshot || '{}');
    const r = renderTracked(snap, next.token, this.base());
    const sender = open[0];
    const res = await this.mail.sendMarketing({ to: next.email, subject: r.subject, html: r.html, text: r.text, sender, unsubscribeUrl: r.unsubscribeUrl });
    next.attempts += 1;
    if (res.ok) { next.status = 'sent'; next.sender = sender; next.sentAt = new Date(); next.error = null; }
    else if (res.auth) { c.status = 'paused'; c.lastError = `Login failed for ${sender}: ${res.error}`.slice(0, 300); await this.camps.save(c); this.logger.error(c.lastError); next.attempts -= 1; }
    else if (res.permanent) { next.status = 'bounced'; next.sender = sender; next.error = String(res.error || '').slice(0, 300); contact.status = 'bounced'; contact.statusAt = new Date(); await this.contacts.save(contact); }
    else if (next.attempts >= 3) { next.status = 'failed'; next.sender = sender; next.error = String(res.error || '').slice(0, 300); }
    else { next.error = String(res.error || '').slice(0, 300); next.notBefore = new Date(Date.now() + 30 * 60000); }
    await this.sends.save(next);
  }

  // ---- tracking (public addresses, found by the secret token of one mail) ----
  private async byToken(token: string) { return token && token.length <= 40 ? this.sends.findOne({ where: { token } }) : null; }

  async trackOpen(token: string, ua?: string) {
    const s = await this.byToken(token); if (!s) return;
    s.opens += 1; if (!s.openedAt) s.openedAt = new Date();
    await this.sends.save(s);
    await this.events.insert({ sendId: s.id, campaignId: s.campaignId, type: 'open', ua: (ua || '').slice(0, 200) || null });
  }

  /** Counts the click and returns the real address (null when the number is unknown). */
  async trackClick(token: string, idx: number, ua?: string): Promise<string | null> {
    const s = await this.byToken(token); if (!s) return null;
    const c = await this.camps.findOne({ where: { id: s.campaignId } });
    const url = c?.snapshot ? (JSON.parse(c.snapshot) as Snapshot).links[idx] : undefined;
    if (!url) return null;
    s.clicks += 1; s.clickedAt = new Date(); if (!s.openedAt) { s.openedAt = new Date(); s.opens = Math.max(1, s.opens); }
    await this.sends.save(s);
    await this.events.insert({ sendId: s.id, campaignId: s.campaignId, type: 'click', url: url.slice(0, 700), ua: (ua || '').slice(0, 200) || null });
    return url;
  }

  async unsubInfo(token: string): Promise<{ email: string; done: boolean } | null> {
    const s = await this.byToken(token); if (!s) return null;
    return { email: s.email, done: !!s.unsubscribedAt };
  }

  async unsubscribe(token: string): Promise<boolean> {
    const s = await this.byToken(token); if (!s) return false;
    if (!s.unsubscribedAt) {
      s.unsubscribedAt = new Date(); await this.sends.save(s);
      await this.events.insert({ sendId: s.id, campaignId: s.campaignId, type: 'unsub', url: null, ua: null });
    }
    const k = await this.contacts.findOne({ where: { id: s.contactId } });
    if (k && k.status !== 'unsubscribed') { k.status = 'unsubscribed'; k.statusAt = new Date(); await this.contacts.save(k); }
    await this.sends.createQueryBuilder().update(EmailSend).set({ status: 'skipped', error: 'Unsubscribed' }).where('contactId = :cid AND status = :q', { cid: s.contactId, q: 'queued' }).execute();
    return true;
  }

  // ---- Excel of one campaign ----
  async exportXlsx(id: number): Promise<{ buffer: Buffer; filename: string }> {
    const c = await this.get(id);
    const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Recipients');
    ws.columns = [{ header: 'email', width: 36 }, { header: 'status', width: 10 }, { header: 'sent from', width: 28 }, { header: 'sent at', width: 20 }, { header: 'opens', width: 8 }, { header: 'first opened', width: 20 }, { header: 'clicks', width: 8 }, { header: 'last click', width: 20 }, { header: 'unsubscribed', width: 20 }, { header: 'error', width: 40 }];
    ws.getRow(1).font = { bold: true, name: 'Arial' };
    const d = (x: Date | null) => (x ? new Date(x).toISOString().replace('T', ' ').slice(0, 16) : '');
    const all = await this.sends.find({ where: { campaignId: id }, order: { id: 'ASC' } });
    for (const s of all) ws.addRow([s.email, s.status, s.sender || '', d(s.sentAt), s.opens, d(s.openedAt), s.clicks, d(s.clickedAt), d(s.unsubscribedAt), s.error || '']);
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    return { buffer: Buffer.from(await wb.xlsx.writeBuffer()), filename: `Campaign_${c.name.replace(/[^A-Za-z0-9]+/g, '_').slice(0, 40)}_${new Date().toISOString().slice(0, 10)}.xlsx` };
  }
}
