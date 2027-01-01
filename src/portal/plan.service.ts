import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Customer, CustomerStatus } from '../customers/customer.entity';
import { LayersService } from '../layers/layers.service';
import { OnboardingService } from '../onboarding/onboarding.service';
import { BillingGateService } from '../billing/billing-gate.service';
import { nowStampInTz, todayInTz } from '../projects/month-cycle';
import { ProjectsService } from '../projects/projects.service';
import { SERVICE_PLANS, checkServices, formModeOf, mirrorOf } from './service-plans';

export const onboardingUrlFor = (c: Customer) =>
  c.onboardingToken ? `${(process.env.ENGINE_PUBLIC_URL || 'https://engine.openinkhub.cloud').replace(/\/+$/, '')}/onboarding.html?token=${c.onboardingToken}` : null;

@Injectable()
export class PlanService {
  private readonly log = new Logger('Plan');
  constructor(
    @InjectRepository(Customer) private readonly customers: Repository<Customer>,
    private readonly onboarding: OnboardingService,
    private readonly projects: ProjectsService,
    private readonly layers: LayersService,
    private readonly billing: BillingGateService,
  ) {}

  // Admin: put the account on hold. No further bill, no Layers for the customer, nothing runs for it; the Admin panel still shows everything.
  async hold(customerId: string, note?: string) {
    const c = await this.customers.findOne({ where: { id: customerId } });
    if (!c) throw new NotFoundException('Customer not found');
    if (c.status === CustomerStatus.PAUSED) throw new ConflictException('The account is already on hold.');
    c.status = CustomerStatus.PAUSED;
    c.holdSince = todayInTz();
    c.holdNote = note ? String(note).trim().slice(0, 255) || null : null;
    await this.customers.save(c);
    return { status: c.status, holdSince: c.holdSince, holdNote: c.holdNote };
  }

  // Admin: resume. The first month that had not started when the account was put on hold starts today (later months follow, 30 days each);
  // months that had already started keep their dates. Unpaid bills take the new dates and the next bill is made as usual.
  async resume(customerId: string) {
    const c = await this.customers.findOne({ where: { id: customerId } });
    if (!c) throw new NotFoundException('Customer not found');
    if (c.status !== CustomerStatus.PAUSED) throw new ConflictException('The account is not on hold.');
    const today = todayInTz();
    const since = c.holdSince || today;
    const months = await this.projects.findAllForCustomer(customerId);
    const next = months.filter((p) => p.monthStartDate && p.monthStartDate >= since).sort((a, b) => a.monthIndex - b.monthIndex)[0];
    if (next?.monthStartDate && next.monthStartDate < today) {
      const days = Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(next.monthStartDate + 'T00:00:00Z')) / 86400000);
      if (days > 0) c.cycleShifts = [...(c.cycleShifts ?? []), { fromMonth: next.monthIndex, days }];
    }
    c.status = c.onboardingCompletedAt || c.source !== 'signup' ? CustomerStatus.ACTIVE : CustomerStatus.ONBOARDING;
    c.holdSince = null;
    c.holdNote = null;
    await this.customers.save(c);
    await this.projects.ensureMonths(customerId);
    await this.billing.redateUnpaid(customerId);
    await this.billing.ensureDrafts(customerId);
    return { status: c.status, resumedMonth: next?.monthCode ?? null, cycleShifts: c.cycleShifts ?? [] };
  }

  catalog() { return SERVICE_PLANS.map(({ id, label, price, group, onboarding, onboardingMode, slots, blurb }) => ({ id, label, price, group, onboarding, onboardingMode, slots, blurb })); }

  // First-login choice. One time: once chosen, only the Admin changes it.
  // One or several services (the first is the main one); the Layers of all of them open.
  async choose(customerId: string, planIds: string[]) {
    const { list, error } = checkServices(planIds.filter(Boolean));
    if (error || !list.length) throw new BadRequestException(error || 'Choose one of the listed services.');
    const plan = list[0];
    const c = await this.customers.findOne({ where: { id: customerId } });
    if (!c) throw new NotFoundException('Customer not found');
    if (c.servicePlan) throw new ConflictException('Your service is already chosen. To change it, write to info@openinkhub.io.');
    c.servicePlan = plan.id;
    c.extraServices = list.length > 1 ? list.slice(1).map((p) => p.id) : null;
    const m = mirrorOf(list);
    c.backlinkPlan = m.backlinkPlan;
    c.guestPostLayer = m.guestPostLayer;
    if (formModeOf(c)) {
      if (!c.onboardingToken) c.onboardingToken = this.onboarding.generateToken();
      await this.customers.save(c);
      // Onboarding mail + form, best effort (the panel also shows the form link, so a mail problem never blocks the customer).
      // Not awaited: a slow or broken mail server must never hold the customer's request (the panel shows the form link anyway).
      void this.onboarding.sendOnboardingEmailIfNeeded({ ...c } as Customer).catch((e: any) => this.log.warn(`Onboarding mail for ${c.id} failed: ${e?.message || e}`));
      return { plan: plan.id, plans: list.map((p) => p.id), onboarding: true, onboardingUrl: onboardingUrlFor(c) };
    }
    // No onboarding for this service: activate now and start the month cycle today.
    c.status = CustomerStatus.ACTIVE;
    if (!c.actDate) c.actDate = nowStampInTz();
    await this.customers.save(c);
    await this.projects.ensureMonths(c.id);
    await this.layers.syncForCustomer(c.id);
    return { plan: plan.id, plans: list.map((p) => p.id), onboarding: false, onboardingUrl: null };
  }
}
