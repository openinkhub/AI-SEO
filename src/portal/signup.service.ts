import { BadRequestException, HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ACCOUNT_PHONE_MESSAGE, normalizeAccountPhone } from '../customers/account-phone';
import { Customer, CustomerStatus } from '../customers/customer.entity';

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const clean = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

// Public "Sign up" request from the customer panel site. It only ever creates a pending customer whose login stays blocked
// until an admin approves it; nothing here sends mail, creates a password or starts any layer.
@Injectable()
export class SignupService {
  private readonly log = new Logger('Signup');
  private readonly hits = new Map<string, number[]>();

  constructor(@InjectRepository(Customer) private readonly customers: Repository<Customer>) {}

  // Requests arrive through the panel server, so one shared cap protects the Engine (the panel server limits each visitor itself).
  private throttle(key: string) {
    const now = Date.now();
    const recent = (this.hits.get(key) || []).filter((t) => now - t < 3600_000);
    if (recent.length >= 30) throw new HttpException('Too many requests. Please try again later.', HttpStatus.TOO_MANY_REQUESTS);
    recent.push(now);
    this.hits.set(key, recent);
  }

  async request(body: any) {
    // Hidden field that people never fill: bots do. Answer as if it worked, store nothing.
    if (clean(body?.hp, 50)) return { ok: true };
    this.throttle('all');
    const companyName = clean(body?.companyName, 120);
    const contactName = clean(body?.contactName, 100);
    const email = clean(body?.email, 160).toLowerCase();
    let website = clean(body?.website, 200);
    const message = clean(body?.message, 500);
    if (companyName.length < 2) throw new BadRequestException('Enter your business name.');
    if (contactName.length < 2) throw new BadRequestException('Enter your name.');
    if (!EMAIL.test(email)) throw new BadRequestException('Enter a valid email address.');
    let phone: string | null = null;
    const rawPhone = clean(body?.phone, 30);
    if (rawPhone) {
      phone = normalizeAccountPhone(rawPhone);
      if (!phone) throw new BadRequestException(ACCOUNT_PHONE_MESSAGE);
    }
    if (website) {
      if (!/^https?:\/\//i.test(website)) website = 'https://' + website;
      try { const u = new URL(website); if (!u.hostname.includes('.')) throw new Error('host'); website = u.toString().slice(0, 200); } catch { throw new BadRequestException('Enter a valid website address.'); }
    }
    // Same answer whether or not the email is already known, so the form cannot be used to find out who is a customer.
    const exists = await this.customers.createQueryBuilder('c').where('LOWER(c.accountEmail) = :e OR LOWER(c.contactEmail) = :e', { e: email }).getCount();
    if (exists) return { ok: true };
    const c = this.customers.create({
      source: 'signup', companyName, website: website || null, contactName, contactEmail: email, accountEmail: email, contactPhone: phone,
      description: message || null, status: CustomerStatus.ONBOARDING,
      loginBlocked: true, loginBlockReason: 'Sign-up request - awaiting approval', loginBlockedAt: new Date(),
    } as Partial<Customer>);
    const saved = await this.customers.save(c);
    this.log.log(`Sign-up request ${saved.id} (${companyName})`);
    return { ok: true };
  }
}
