import { BadRequestException, ForbiddenException, HttpException, HttpStatus, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'crypto';
import { LessThan, Repository } from 'typeorm';
import { Customer } from '../customers/customer.entity';
import { EmailService } from '../email/email.service';
import { CustomerAccount } from './customer-account.entity';
import { PasswordResetToken } from './password-reset-token.entity';
import { hashPassword, passwordProblem, verifyPassword } from './password';
import { LoginLimiter } from './login-limiter';

const lc = (s: string | null | undefined) => (s || '').trim().toLowerCase();
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const HOUR = 60 * 60_000;
const whole = () => new Date(Math.floor(Date.now() / 1000) * 1000); // whole seconds: the database must not round it up
const GENERIC = 'If that login belongs to an account, we have sent a link to its email address. It works once and for one hour.';

// Change password (signed in), forgot password (email link) and the reset itself.
@Injectable()
export class PasswordService {
  private readonly log = new Logger('Password');
  private readonly hits = new Map<string, number[]>();
  private readonly changeLimiter = new LoginLimiter();

  constructor(
    @InjectRepository(CustomerAccount) private readonly accounts: Repository<CustomerAccount>,
    @InjectRepository(Customer) private readonly customers: Repository<Customer>,
    @InjectRepository(PasswordResetToken) private readonly tokens: Repository<PasswordResetToken>,
    private readonly email: EmailService,
    private readonly jwt: JwtService,
  ) {}

  // true = over the limit (max `n` hits per hour for this key)
  private over(key: string, n: number): boolean {
    const now = Date.now();
    const recent = (this.hits.get(key) || []).filter((t) => now - t < HOUR);
    const full = recent.length >= n;
    if (!full) recent.push(now);
    this.hits.set(key, recent);
    if (this.hits.size > 20000) for (const [k, v] of this.hits) if (!v.some((t) => now - t < HOUR)) this.hits.delete(k);
    return full;
  }

  // The customer a login name or email belongs to, and the address the link goes to. Older customers whose password format could not
  // be imported have no sign-in account yet: they are found by the email on their customer record and get one when they set a password.
  private async find(identifier: string): Promise<{ cust: Customer; to: string } | null> {
    const id = lc(identifier).slice(0, 120);
    if (!id) return null;
    const acc = (await this.accounts.findOne({ where: { email: id } })) || (await this.accounts.createQueryBuilder('a').where('LOWER(a.login) = :id', { id }).getOne());
    if (acc) {
      const cust = await this.customers.findOne({ where: { id: acc.customerId } });
      const to = lc(acc.email) || lc(cust?.accountEmail);
      return cust && to ? { cust, to } : null;
    }
    if (!id.includes('@')) return null;
    const list = await this.customers.createQueryBuilder('c')
      .where('LOWER(c.accountEmail) = :id OR LOWER(c.contactEmail) = :id OR LOWER(c.notificationEmail) = :id', { id }).limit(2).getMany();
    return list.length === 1 ? { cust: list[0], to: id } : null;   // two customers with the same email: ask support instead
  }

  async forgot(identifier: string, ip: string, resetBase: string) {
    if (this.over(`ip:${ip}`, 5)) throw new HttpException('Too many requests. Please try again later.', HttpStatus.TOO_MANY_REQUESTS);
    const found = await this.find(identifier);
    if (!found || found.cust.loginBlocked || this.over(`mail:${found.to}`, 3)) return { ok: true, message: GENERIC };
    await this.tokens.delete({ customerId: found.cust.id });                 // one live link per customer
    await this.tokens.delete({ expiresAt: LessThan(new Date()) });           // housekeeping
    const token = randomBytes(32).toString('hex');
    await this.tokens.save(this.tokens.create({ customerId: found.cust.id, tokenHash: sha(token), expiresAt: new Date(Date.now() + HOUR) }));
    const sent = await this.email.sendPasswordResetEmail(found.to, found.cust.contactName || found.cust.companyName || '', `${resetBase}/reset-password?token=${token}`);
    if (!sent) this.log.warn(`Reset email to a customer was not sent (SMTP not set up or refused): ${found.cust.id}`);
    return { ok: true, message: GENERIC };
  }

  // Is this link still usable? (so the page can say so before the customer types a password)
  async linkOk(token: string): Promise<boolean> {
    if (!/^[a-f0-9]{64}$/.test(token)) return false;
    const row = await this.tokens.findOne({ where: { tokenHash: sha(token) } });
    return !!row && row.expiresAt.getTime() > Date.now();
  }

  async reset(token: string, password: string, ip: string) {
    if (this.over(`reset:${ip}`, 20)) throw new HttpException('Too many requests. Please try again later.', HttpStatus.TOO_MANY_REQUESTS);
    const bad = new BadRequestException('This link is not valid any more. Please ask for a new one.');
    if (!/^[a-f0-9]{64}$/.test(token)) throw bad;
    const row = await this.tokens.findOne({ where: { tokenHash: sha(token) } });
    if (!row || row.expiresAt.getTime() <= Date.now()) throw bad;
    const cust = await this.customers.findOne({ where: { id: row.customerId } });
    if (!cust || cust.loginBlocked) throw bad;
    let acc = await this.accounts.findOne({ where: { customerId: cust.id } });
    const mail = lc(acc?.email) || lc(cust.accountEmail) || lc(cust.contactEmail);
    const weak = passwordProblem(password, mail);
    if (weak) throw new BadRequestException(weak);                                  // the link stays usable
    if (!acc) {
      if (!mail) throw bad;
      acc = this.accounts.create({ customerId: cust.id, wpUserId: cust.wpUserId, login: mail.slice(0, 60), email: mail.slice(0, 100), lastLoginAt: null });
    }
    acc.passwordHash = await hashPassword(password); acc.hashKind = 'bcrypt'; acc.passwordChangedAt = whole();
    await this.accounts.save(acc);
    await this.tokens.delete({ customerId: cust.id });
    this.log.log(`Password reset by email link: customer ${cust.id}`);
    return { ok: true };
  }

  // Signed in: current password + a new one. Returns a fresh token (the change ends every earlier session, this one included).
  async change(customerId: string, current: string, next: string) {
    const acc = await this.accounts.findOne({ where: { customerId } });
    if (!acc) throw new UnauthorizedException('Session ended');
    this.changeLimiter.assertAllowed(customerId, 'change');
    if (!(await verifyPassword(current, acc.passwordHash))) { this.changeLimiter.failed(customerId, 'change'); throw new BadRequestException('Your current password is not correct.'); }
    const weak = passwordProblem(next, acc.email);
    if (weak) throw new BadRequestException(weak);
    if (next === current) throw new BadRequestException('The new password must be different from the current one.');
    acc.passwordHash = await hashPassword(next); acc.hashKind = 'bcrypt'; acc.passwordChangedAt = whole();
    await this.accounts.save(acc);
    await this.tokens.delete({ customerId });
    this.changeLimiter.succeeded(customerId, 'change');
    return { ok: true, token: await this.jwt.signAsync({ sub: acc.customerId, aid: acc.id, role: 'customer' }) };
  }
}
