import { BadRequestException, HttpException, HttpStatus, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { Repository } from 'typeorm';
import { Customer } from '../customers/customer.entity';
import { CustomerAccount } from './customer-account.entity';
import { hashKindOf, hashPassword, verifyPassword } from './password';
import { billOf, formModeOf, guestNeeded, servicesLabel, servicesOf, slotsOf, uniqueNeeded } from './service-plans';
import { onboardingUrlFor } from './plan.service';
import { parseWpUsersSql } from './wp-users-sql';
import { normalizeAccountPhone } from '../customers/account-phone';
import { validateLightProfile } from '../customers/profile-required';
import { LoginLimiter } from './login-limiter';

// A real bcrypt hash of a random text: an unknown login costs the same time as a known one (no way to tell which logins exist).
const DUMMY_HASH = bcrypt.hashSync(Math.random().toString(36) + Date.now(), 12);

// Account fields filled from the company profile when the account columns are empty (older customers keep these in the profile).
const prof = (p: Record<string, unknown> | null | undefined, ...keys: string[]): string | null => {
  for (const k of keys) {
    const v = p?.[k];
    const t = Array.isArray(v) ? v.join(', ') : typeof v === 'string' ? v.trim() : '';
    if (t && t.toUpperCase() !== 'NA') return t;
  }
  return null;
};

const lc = (s: string | null | undefined) => (s || '').trim().toLowerCase();

@Injectable()
export class CustomerAccountsService {
  private readonly log = new Logger('CustomerAccounts');
  private readonly limiter = new LoginLimiter();

  constructor(
    @InjectRepository(CustomerAccount) private readonly repo: Repository<CustomerAccount>,
    @InjectRepository(Customer) private readonly customers: Repository<Customer>,
    private readonly jwt: JwtService,
  ) {}

  // Admin: load login, email and password hash from a wp_users export. Existing accounts are updated, never duplicated.
  // A password the customer already moved to the Engine (plain bcrypt) is kept unless force is true.
  async importSql(sql: string, force = false) {
    const users = parseWpUsersSql(sql);
    if (!users.length) throw new BadRequestException('No wp_users rows found in that file.');
    const all = await this.customers.find();
    const byWp = new Map(all.filter((c) => c.wpUserId).map((c) => [String(c.wpUserId), c]));
    const byEmail = new Map<string, Customer>();
    for (const c of all) for (const e of [c.accountEmail, c.contactEmail]) if (e && !byEmail.has(lc(e))) byEmail.set(lc(e), c);
    const taken = new Set<string>();
    const report: { login: string; email: string; customer: string | null; result: string }[] = [];
    for (const u of users) {
      const cust = byWp.get(u.ID) || byEmail.get(lc(u.user_email)) || null;
      const row = { login: u.user_login, email: u.user_email, customer: cust ? cust.companyName : null };
      if (!cust) { report.push({ ...row, result: 'skipped: no matching customer (not a customer account)' }); continue; }
      if (taken.has(cust.id)) { report.push({ ...row, result: 'skipped: this customer already has an account from another row' }); continue; }
      if (!hashKindOf(u.user_pass)) { report.push({ ...row, result: 'skipped: password hash format not supported' }); continue; }
      taken.add(cust.id);
      let acc = await this.repo.findOne({ where: { customerId: cust.id } });
      const isNew = !acc;
      if (!acc) acc = this.repo.create({ customerId: cust.id });
      acc.wpUserId = u.ID; acc.login = u.user_login.slice(0, 60); acc.email = lc(u.user_email).slice(0, 100);
      const keep = !isNew && acc.hashKind === 'bcrypt' && !force;
      if (!keep) { acc.passwordHash = u.user_pass; acc.hashKind = hashKindOf(u.user_pass)!; }
      await this.repo.save(acc);
      report.push({ ...row, result: isNew ? 'created' : keep ? 'updated login and email (password already moved to the Engine, kept)' : 'updated' });
    }
    return { rows: users.length, created: report.filter((r) => r.result === 'created').length, updated: report.filter((r) => r.result.startsWith('updated')).length, skipped: report.filter((r) => r.result.startsWith('skipped')).length, report };
  }

  // Admin list, never with hashes.
  async list() {
    const rows = await this.repo.find({ order: { login: 'ASC' } });
    const cust = new Map((await this.customers.find()).map((c) => [c.id, c.companyName]));
    return rows.map((r) => ({ customerId: r.customerId, customer: cust.get(r.customerId) || null, login: r.login, email: r.email, hashKind: r.hashKind, lastLoginAt: r.lastLoginAt }));
  }


  // Customer sign-in: email or login name + password. The token carries the customer id (never taken from a URL).
  // Wrong passwords are limited per login+address, per login and per address (see login-limiter.ts); the same answer is given for an
  // unknown login and a wrong password, and takes the same time.
  async login(identifier: string, password: string, ip: string) {
    const id = lc(identifier).slice(0, 120);
    const addr = (ip || 'unknown').slice(0, 64);
    if (!id || !password || password.length > 200) throw new UnauthorizedException('Invalid login or password');
    this.limiter.assertAllowed(id, addr);
    const acc = (await this.repo.findOne({ where: { email: id } })) || (await this.repo.createQueryBuilder('a').where('LOWER(a.login) = :id', { id }).getOne());
    const ok = acc ? await verifyPassword(password, acc.passwordHash) : (await bcrypt.compare(password, DUMMY_HASH), false);
    if (!ok || !acc) { this.limiter.failed(id, addr); throw new UnauthorizedException('Invalid login or password'); }
    const cust = await this.customers.findOne({ where: { id: acc.customerId } });
    if (!cust) throw new UnauthorizedException('Invalid login or password');
    if (cust.loginBlocked) throw new UnauthorizedException('This account is temporarily blocked. Please contact support.');
    this.limiter.succeeded(id, addr);
    if (acc.hashKind === 'wp') { acc.passwordHash = await hashPassword(password); acc.hashKind = 'bcrypt'; }
    acc.lastLoginAt = new Date();
    await this.repo.save(acc);
    const token = await this.jwt.signAsync({ sub: acc.customerId, aid: acc.id, role: 'customer' });
    return { token, customer: { id: cust.id, companyName: cust.companyName, email: acc.email } };
  }

  // The signed-in customer (never other customers). wpUserId is what the panel server uses to address the read-only Layer endpoints.
  async me(customerId: string) {
    const cust = await this.customers.findOne({ where: { id: customerId } });
    if (!cust || cust.loginBlocked) throw new UnauthorizedException('Session ended');
    const acc = await this.repo.findOne({ where: { customerId } });
    const p = (cust.profile ?? {}) as Record<string, unknown>;
    const address = cust.address || [prof(p, 'address_line_1'), prof(p, 'address_line_2'), prof(p, 'town'), prof(p, 'state'), prof(p, 'pincode'), prof(p, 'country')].filter(Boolean).join(', ') || null;
    return {
      id: cust.id, wpUserId: cust.wpUserId, companyName: cust.companyName, website: cust.website || prof(p, 'domain'), industry: cust.industry || prof(p, 'industry'),
      description: cust.description || prof(p, 'business_about', 'company_profile', 'product_short_description', 'mission_statement'),
      contactName: cust.contactName || prof(p, 'contact_person', 'author_full_name'),
      contactEmail: cust.contactEmail || prof(p, 'public_email'),
      contactPhone: cust.contactPhone || normalizeAccountPhone(prof(p, 'phone', 'contact_whatsapp')) || null,
      address, loginEmail: acc?.email || cust.accountEmail, login: acc?.login || null, status: cust.status,
      actDate: cust.actDate, backlinkPlan: cust.backlinkPlan, guestPostLayer: cust.guestPostLayer,
      onboardingCompleted: !!cust.onboardingCompletedAt,
      // Short plans: new required details (business fields, pair counts) an already-registered customer still has to add.
      updateNeeded: formModeOf(cust) === 'light' && !!cust.onboardingCompletedAt
        ? validateLightProfile(cust.profile ?? {}, false, slotsOf(cust), guestNeeded(cust), uniqueNeeded(cust)) : [],
      // Short plans (Guest Post / 1000 Backlinks): the panel shows only the details they gave (author, pages, keywords) instead of the company profile.
      shortForm: formModeOf(cust) === 'light' ? {
        slots: slotsOf(cust),
        details: ([['Brand name', 'brand_name'], ...(guestNeeded(cust) ? ([['Industry', 'industry'], ['Business domain', 'business_domain'], ['Sector', 'sector'], ['Primary category', 'primary_business_category'], ['Secondary categories', 'secondary_business_categories'], ['Business model', 'business_model'], ['Service area', 'service_area'], ['Areas served', 'areas_served'], ['Country', 'country'], ['State', 'state'], ['Town / city', 'town'] ] as [string, string][]) : []), ['Author name', 'contact_person'], ['Designation', 'contact_designation'], ['Mobile / WhatsApp', 'contact_whatsapp'], ['Qualification', 'contact_qualification'], ['Experience', 'contact_experience'], ['Expertise', 'contact_expertise'], ['LinkedIn', 'contact_linkedin_url'], ['Bio', 'contact_bio'], ['Accuracy of business information confirmed', 'content_responsibility']] as [string, string][])
          .map(([label, k]) => ({ label, value: Array.isArray(p[k]) ? (p[k] as string[]).join(', ') : String(p[k] ?? '') })),
        pages: Array.isArray(p['target_pages']) ? (p['target_pages'] as string[]) : [],
        keywords: Array.isArray(p['seed_keywords']) ? (p['seed_keywords'] as string[]) : [],
      } : null,
      servicePlan: cust.servicePlan,
      servicePlanLabel: servicesLabel(cust),
      servicePrice: servicesOf(cust).length ? billOf(cust, true) : null,
      // Every service the customer holds (the first is the main one) and the Layers the Admin hid from his panel.
      services: servicesOf(cust).map((p) => p.id),
      hiddenLayers: cust.hiddenLayers ?? [],
      onHold: cust.status === 'paused', holdSince: cust.holdSince ?? null, holdNote: cust.holdNote ?? null,
      // Customers who signed up here must choose a service on first login; those set up by the Admin never see this.
      needsPlan: cust.source === 'signup' && !cust.servicePlan,
      // Only a customer who signed up on the new site is held at the onboarding step. Older (WordPress) customers already have their profile and go straight to the panel.
      onboardingPending: cust.source === 'signup' && !!formModeOf(cust) && !cust.onboardingCompletedAt,
      onboardingUrl: formModeOf(cust) ? onboardingUrlFor(cust) : null,
    };
  }
}
