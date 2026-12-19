import { BadRequestException, ConflictException, HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Customer, CustomerStatus } from '../customers/customer.entity';
import { CustomerAccount } from './customer-account.entity';
import { hashPassword } from './password';
import { ACCOUNT_PHONE_MESSAGE, normalizeAccountPhone } from '../customers/account-phone';

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const clean = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

// Public sign-up from the customer panel site: email, password and website only. The account works at once (log in, then choose
// the service); onboarding and the month cycle start later (see PlanService and OnboardingService).
@Injectable()
export class SignupService {
  private readonly log = new Logger('Signup');
  private readonly hits = new Map<string, number[]>();

  constructor(
    @InjectRepository(Customer) private readonly customers: Repository<Customer>,
    @InjectRepository(CustomerAccount) private readonly accounts: Repository<CustomerAccount>,
  ) {}

  // Requests arrive through the panel server, so one shared cap protects the Engine (the panel server limits each visitor itself).
  private throttle(key: string, max = 60) {
    const now = Date.now();
    const recent = (this.hits.get(key) || []).filter((t) => now - t < 3600_000);
    if (recent.length >= max) throw new HttpException('Too many requests. Please try again later.', HttpStatus.TOO_MANY_REQUESTS);
    recent.push(now);
    this.hits.set(key, recent);
  }

  async request(body: any) {
    // Hidden field that people never fill: bots do. Answer as if it worked, store nothing.
    if (clean(body?.hp, 50)) return { ok: true };
    this.throttle('all');
    const ip = clean(body?.clientIp, 64);
    if (ip) this.throttle('ip:' + ip, 10); // at most 10 attempts per hour from one address
    const email = clean(body?.email, 160).toLowerCase();
    const password = String(body?.password ?? '');
    let website = clean(body?.website, 200);
    if (!EMAIL.test(email)) throw new BadRequestException('Enter a valid email address.');
    if (password.length < 8) throw new BadRequestException('Choose a password of at least 8 characters.');
    if (password.length > 72) throw new BadRequestException('The password can be at most 72 characters.');
    const phone = normalizeAccountPhone(clean(body?.phone, 30));
    if (!clean(body?.phone, 30)) throw new BadRequestException('Enter your mobile / WhatsApp number.');
    if (!phone) throw new BadRequestException(ACCOUNT_PHONE_MESSAGE);
    if (!website) throw new BadRequestException('Enter your website address.');
    if (!/^https?:\/\//i.test(website)) website = 'https://' + website;
    let host = '';
    try { const u = new URL(website); host = u.hostname.replace(/^www\./, ''); if (!host.includes('.')) throw new Error('host'); website = u.origin + (u.pathname === '/' ? '/' : u.pathname); } catch { throw new BadRequestException('Enter a valid website address.'); }

    const taken = await this.accounts.createQueryBuilder('a').where('LOWER(a.email) = :e OR LOWER(a.login) = :e', { e: email }).getCount()
      + (await this.customers.createQueryBuilder('c').where('LOWER(c.accountEmail) = :e OR LOWER(c.contactEmail) = :e', { e: email }).getCount());
    if (taken) throw new ConflictException('An account with this email already exists. Please log in.');

    const saved = await this.customers.save(this.customers.create({
      source: 'signup', companyName: host.slice(0, 120), website: website.slice(0, 200), contactEmail: email, accountEmail: email, contactPhone: phone,
      signupIp: ip || null, signupUserAgent: clean(body?.clientUa, 200) || null, signupAt: new Date(),
      status: CustomerStatus.ONBOARDING, loginBlocked: false,
    } as Partial<Customer>));
    // Layer results and invoices are looked up by this id (WordPress-synced customers use their WP user id): give a sign-up customer a stable id of its own.
    saved.wpUserId = 'oh-' + saved.id.replace(/-/g, '').slice(0, 20);
    await this.customers.save(saved);
    await this.accounts.save(this.accounts.create({
      customerId: saved.id, wpUserId: saved.wpUserId, login: email.slice(0, 60), email: email.slice(0, 100), passwordHash: await hashPassword(password), hashKind: 'bcrypt', lastLoginAt: null,
    }));
    this.log.log(`Sign-up ${saved.id} (${host}) from ${ip || 'unknown'}`);
    return { ok: true };
  }
}
