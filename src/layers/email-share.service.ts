import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes, timingSafeEqual } from 'crypto';
import { Repository } from 'typeorm';
import { EmailShare } from './email-share.entity';

export const EMAIL_LIVE_PATH = '/api/v1/email-marketing/live/';

// The permanent link of the Email Marketing report. The page behind it is built from the current data on every visit, so it always shows the latest links and checks.
@Injectable()
export class EmailShareService {
  constructor(@InjectRepository(EmailShare) private readonly repo: Repository<EmailShare>) {}

  private async row(): Promise<EmailShare> {
    let r = await this.repo.findOne({ where: { id: 'live' } });
    if (!r) r = await this.repo.save(this.repo.create({ id: 'live', token: randomBytes(24).toString('base64url'), createdAt: new Date() }));
    return r;
  }

  async get() { const r = await this.row(); return { path: EMAIL_LIVE_PATH + r.token, createdAt: r.createdAt }; }

  /** The current link, or null when the Admin has not created one yet (never creates it). */
  async current(): Promise<{ path: string; createdAt: Date } | null> {
    const r = await this.repo.findOne({ where: { id: 'live' } });
    return r ? { path: EMAIL_LIVE_PATH + r.token, createdAt: r.createdAt } : null;
  }

  /** A new link; the old one stops working at once. */
  async rotate() {
    const r = await this.row();
    r.token = randomBytes(24).toString('base64url'); r.createdAt = new Date();
    await this.repo.save(r);
    return { path: EMAIL_LIVE_PATH + r.token, createdAt: r.createdAt };
  }

  async valid(token: string): Promise<boolean> {
    const r = await this.repo.findOne({ where: { id: 'live' } });
    if (!r || !token) return false;
    const a = Buffer.from(String(token)), b = Buffer.from(r.token);
    return a.length === b.length && timingSafeEqual(a, b);
  }
}
