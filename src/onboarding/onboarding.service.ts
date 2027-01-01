import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomBytes } from 'crypto';
import { Customer, CustomerStatus } from '../customers/customer.entity';
import { ProjectsService } from '../projects/projects.service';
import { nowStampInTz } from '../projects/month-cycle';
import { EmailService } from '../email/email.service';
import { SubmitOnboardingDto } from './dto/submit-onboarding.dto';
import { normalizeProfile } from '../customers/profile-normalize';
import { lightKeysFor, validateLightProfile, validateProfile } from '../customers/profile-required';
import { onboardingPlanOf, needsTagline } from '../portal/service-plans';
import { normalizeAccountPhone } from '../customers/account-phone';
import { completionHooks } from './completion-hooks';

// Decided 2026-10-06: the Engine now owns the whole onboarding form, not
// just the data store behind it - WP no longer sends this email or hosts
// this page (see KP21_Customer_Signup v8.9.257). A bearer token, not a
// JWT/login, is deliberately how this is protected: the customer never
// gets an Engine account/password for this - the emailed link itself is
// the credential, same trust model as a password-reset link.
@Injectable()
export class OnboardingService {
  private readonly logger = new Logger(OnboardingService.name);

  constructor(
    @InjectRepository(Customer) private customers: Repository<Customer>,
    private projects: ProjectsService,
    private email: EmailService,
  ) {}

  generateToken(): string {
    return randomBytes(24).toString('hex');
  }

  // Called from WpIntegrationService.upsertFromWp() right after a brand
  // new wp_sync customer is created. Best-effort and non-blocking by
  // design (mirrors WpClientService.notifyOnboardingReady) - a signup must
  // never fail or stall because the Engine's SMTP isn't configured yet.
  // Only stamps onboardingEmailSentAt on a confirmed send, so a failed/
  // unconfigured attempt is retried on the next wp-sync call rather than
  // silently marked as handled.
  async sendOnboardingEmailIfNeeded(customer: Customer): Promise<void> {
    if (customer.onboardingEmailSentAt) return; // already sent once
    if (!customer.contactEmail) {
      this.logger.warn(
        `Customer ${customer.id} has no contactEmail - cannot send onboarding email`,
      );
      return;
    }
    if (!customer.onboardingToken) {
      customer.onboardingToken = this.generateToken();
    }
    const base =
      process.env.ENGINE_PUBLIC_URL?.replace(/\/+$/, '') ||
      'https://engine.openinkhub.cloud';
    const link = `${base}/onboarding.html?token=${customer.onboardingToken}`;
    const sent = await this.email.sendOnboardingEmail(
      customer.contactEmail,
      customer.companyName,
      link,
      false,
      this.accountInfo(customer),
      this.modeFor(customer) === 'light' ? this.slotsFor(customer) : 0,
      this.guestFor(customer),
      this.uniqueFor(customer),
    );
    if (sent) customer.onboardingEmailSentAt = new Date();
    await this.customers.save(customer);
  }

  // Username + login URL shown in the onboarding email. Only customers that
  // came from WordPress have a real login name.
  private accountInfo(customer: Customer): { username: string | null; loginUrl: string | null } {
    return {
      username: customer.wpUserId ? customer.userName : null,
      loginUrl: customer.portalLoginUrl || process.env.CUSTOMER_PORTAL_URL || null,
    };
  }

  // Admin action ("Send again"): re-sends the onboarding link so the
  // customer can finish or update the profile. Mandatory fields still apply, and
  // the form opens pre-filled with everything already recorded. Unlike the
  // signup path this does NOT no-op after the first send, and it fails
  // loudly (the admin is watching) instead of swallowing a mail error.
  async resendOnboardingEmail(customerId: string): Promise<Customer> {
    const customer = await this.customers.findOne({ where: { id: customerId } });
    if (!customer) throw new NotFoundException(`Customer ${customerId} not found`);
    const to = customer.notificationEmail || customer.contactEmail || customer.accountEmail;
    if (!to) throw new BadRequestException('This customer has no email address on file.');
    if (!customer.onboardingToken) customer.onboardingToken = this.generateToken();
    const base =
      process.env.ENGINE_PUBLIC_URL?.replace(/\/+$/, '') ||
      'https://engine.openinkhub.cloud';
    const link = `${base}/onboarding.html?token=${customer.onboardingToken}`;
    const sent = await this.email.sendOnboardingEmail(
      to,
      customer.companyName,
      link,
      true,
      this.accountInfo(customer),
      this.modeFor(customer) === 'light' ? this.slotsFor(customer) : 0,
      this.guestFor(customer),
      this.uniqueFor(customer),
    );
    if (!sent) {
      throw new ServiceUnavailableException(
        'The email could not be sent. Check the SMTP settings on the server.',
      );
    }
    customer.onboardingEmailSentAt = new Date();
    return this.customers.save(customer);
  }

  // 'light' = Verified Author details + website pages + seed keywords (Guest Post / 1000 Backlinks); 'full' = the whole Company Profile.
  // A customer without a chosen service (older customers) keeps the full form.
  modeFor(customer: Customer): 'full' | 'light' {
    return onboardingPlanOf(customer)?.onboardingMode === 'light' ? 'light' : 'full';
  }

  // Everything that must be true before onboarding counts as complete (light plans: only their own fields), then the same effects whether the
  // customer pressed Submit or the admin completed it in the dashboard: customer active and, for panel sign-ups, the month cycle starts today.
  private applyCompletion(customer: Customer): void {
    const light = this.modeFor(customer) === 'light';
    const problems = light ? validateLightProfile(customer.profile ?? {}, false, this.slotsFor(customer), this.guestFor(customer), this.uniqueFor(customer)) : validateProfile(customer.profile ?? {}, false, this.taglineFor(customer));
    if (problems.length) throw new BadRequestException(`Profile incomplete - ${problems.join('; ')}.`);
    customer.onboardingCompletedAt = new Date();
    if (customer.status === CustomerStatus.ONBOARDING) customer.status = CustomerStatus.ACTIVE;
    if (customer.source === 'signup' && !customer.actDate) customer.actDate = nowStampInTz();
  }

  // Admin "Mark onboarding complete": the admin filled the same fields in the dashboard on the customer's behalf.
  async completeByAdmin(id: string): Promise<Customer> {
    const customer = await this.customers.findOne({ where: { id } });
    if (!customer) throw new NotFoundException('Customer not found');
    this.applyCompletion(customer);
    const saved = await this.customers.save(customer);
    if (!(saved.source === 'signup' && !saved.actDate)) await this.projects.ensureMonths(saved.id);
    await this.runCompletionHooks(saved);
    return saved;
  }

  // After a complete onboarding (and once the month shells exist): start the work that depends on it, e.g. the Backlinks 1000 plan. Best-effort.
  private async runCompletionHooks(c: Customer): Promise<void> {
    if (!c.onboardingCompletedAt || (c.source === 'signup' && !c.actDate)) return;
    for (const h of completionHooks) {
      try { await h.run(c.id); } catch (e) { this.logger.warn(`Onboarding hook "${h.name}" failed for ${c.id}: ${(e as Error).message}`); }
    }
  }

  // What a short-form customer still has to add (new required fields, new pair counts). Empty = up to date.
  detailsMissing(customer: Customer): string[] {
    if (this.modeFor(customer) !== 'light') return [];
    return validateLightProfile(customer.profile ?? {}, false, this.slotsFor(customer), this.guestFor(customer), this.uniqueFor(customer));
  }

  // Short-plan (Guest Post / Backlinks 1000) customers whose registration details no longer meet the rules (admin list, and "ask them all to update").
  async guestUpdateList(): Promise<{ id: string; companyName: string; email: string | null; plan: string | null; missing: string[] }[]> {
    const all = await this.customers.find();
    return all.filter((c) => this.modeFor(c) === 'light').map((c) => ({
      id: c.id, companyName: c.companyName, email: c.notificationEmail || c.contactEmail || c.accountEmail || null,
      plan: c.servicePlan, missing: this.detailsMissing(c),
    })).filter((x) => x.missing.length);
  }

  // Sends the onboarding link again (the form opens pre-filled) to every Guest Post customer who still has to update.
  async requestGuestUpdates(): Promise<{ sent: number; failed: { id: string; companyName: string; reason: string }[]; noEmail: string[] }> {
    const list = await this.guestUpdateList();
    let sent = 0; const failed: { id: string; companyName: string; reason: string }[] = []; const noEmail: string[] = [];
    for (const x of list) {
      if (!x.email) { noEmail.push(x.companyName); continue; }
      try { await this.resendOnboardingEmail(x.id); sent++; } catch (e: any) { failed.push({ id: x.id, companyName: x.companyName, reason: String(e?.message || e).slice(0, 120) }); }
    }
    return { sent, failed, noEmail };
  }

  slotsFor(customer: Customer): number { return onboardingPlanOf(customer)?.slots ?? 6; }
  // Guest Post plans also ask for the business classification and location.
  guestFor(customer: Customer): boolean { const b = onboardingPlanOf(customer)?.backlinkPlan; return b === 'guest_post' || b === 'backlinks_500' || b === 'backlinks_1000'; }
  // 1000 Backlinks: the 6 keywords and the 6 pages must all be different.
  taglineFor(customer: Customer): boolean { return needsTagline(customer); }

  uniqueFor(customer: Customer): boolean { const b = onboardingPlanOf(customer)?.backlinkPlan; return b === 'backlinks_500' || b === 'backlinks_1000'; }

  async findByToken(token: string): Promise<Customer> {
    const customer = await this.customers.findOne({
      where: { onboardingToken: token },
    });
    if (!customer) {
      throw new NotFoundException('Onboarding link not found or expired');
    }
    return customer;
  }

  // Merge, not replace - a key present in dto.profile overwrites, a key
  // simply absent (not part of whichever section/chunk posted this call)
  // is preserved. Required since 2026-10-07: the form now saves one field-
  // group at a time (Hostinger's edge CDN blocks any request body over 11
  // total JSON keys with a bare 403 "Forbidden", confirmed by direct
  // testing - purely a key-count limit, unrelated to content; ~75 fields
  // in one POST always hit it). Mirrors CustomersService.update()'s same
  // fix on the Admin dashboard side.
  //
  // Fixed 2026-10-07: status/onboardingCompletedAt used to be stamped on
  // every call, which was correct for a single one-shot submit but became
  // a bug once submission was split into one call per section - status
  // would have flipped to ACTIVE after the customer saved just the first
  // of ~7 sections. Completion is now its own explicit signal (`complete:
  // true`, sent with no profile payload by a dedicated "Submit profile"
  // control, separate from each section's own "Save this section"), so a
  // partial save never marks the profile done, and a group save and the
  // completion call can arrive as two separate requests in either order.
  async submitProfile(token: string, dto: SubmitOnboardingDto): Promise<Customer> {
    const customer = await this.findByToken(token);
    const light = this.modeFor(customer) === 'light';
    if (dto.profile) {
      let incoming = normalizeProfile(dto.profile);
      // The short form only ever stores its own fields.
      if (light) incoming = Object.fromEntries(Object.entries(incoming).filter(([k]) => lightKeysFor(this.guestFor(customer)).includes(k))) as typeof incoming;
      const problems = light ? validateLightProfile(incoming, true, this.slotsFor(customer), this.guestFor(customer), this.uniqueFor(customer)) : validateProfile(incoming, true, this.taglineFor(customer));
      if (problems.length) throw new BadRequestException(`Not saved - ${problems.join('; ')}.`);
      customer.profile = { ...(customer.profile ?? {}), ...incoming };
      const brandName = incoming['brand_name'];
      if (typeof brandName === 'string' && brandName.trim()) {
        customer.companyName = brandName.trim();
      }
      // The account phone (ACT card) follows the mobile given on the form, unless one is already set (never overwrites an admin-entered number).
      const mobile = normalizeAccountPhone(incoming['contact_whatsapp'] ?? incoming['phone']);
      if (mobile && !customer.contactPhone) customer.contactPhone = mobile;
      const domain = incoming['domain'];
      if (typeof domain === 'string' && domain.trim() && !customer.website) {
        customer.website = domain.trim();
      }
    }
    if (dto.notificationEmail !== undefined) {
      customer.notificationEmail = dto.notificationEmail.trim() || null;
    }
    if (dto.complete) this.applyCompletion(customer);
    const saved = await this.customers.save(customer);
    // "M0 & M1 should be present, with no data" applies here too - a
    // customer who completes onboarding straight from the emailed link
    // (never touched by Admin) still gets their Month shells. ensureMonths
    // is idempotent, so calling it on every section save (not just on
    // complete) is harmless and keeps this working even if the customer
    // never clicks the final "Submit profile" control.
    // Sign-up customers get their months only once registration is complete (actDate set above).
    if (!(saved.source === 'signup' && !saved.actDate)) await this.projects.ensureMonths(saved.id);
    if (dto.complete) await this.runCompletionHooks(saved);
    return saved;
  }
}
