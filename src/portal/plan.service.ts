import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Customer, CustomerStatus } from '../customers/customer.entity';
import { LayersService } from '../layers/layers.service';
import { OnboardingService } from '../onboarding/onboarding.service';
import { nowStampInTz } from '../projects/month-cycle';
import { ProjectsService } from '../projects/projects.service';
import { SERVICE_PLANS, planById } from './service-plans';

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
  ) {}

  catalog() { return SERVICE_PLANS.map(({ id, label, price, group, onboarding, onboardingMode, slots, blurb }) => ({ id, label, price, group, onboarding, onboardingMode, slots, blurb })); }

  // First-login choice. One time: once chosen, only the Admin changes it.
  async choose(customerId: string, planId: string) {
    const plan = planById(planId);
    if (!plan) throw new BadRequestException('Choose one of the listed services.');
    const c = await this.customers.findOne({ where: { id: customerId } });
    if (!c) throw new NotFoundException('Customer not found');
    if (c.servicePlan) throw new ConflictException('Your service is already chosen. To change it, write to info@openinkhub.io.');
    c.servicePlan = plan.id;
    c.backlinkPlan = plan.backlinkPlan;
    c.guestPostLayer = plan.guestPostLayer;
    if (plan.onboardingMode) {
      if (!c.onboardingToken) c.onboardingToken = this.onboarding.generateToken();
      await this.customers.save(c);
      // Onboarding mail + form, best effort (the panel also shows the form link, so a mail problem never blocks the customer).
      // Not awaited: a slow or broken mail server must never hold the customer's request (the panel shows the form link anyway).
      void this.onboarding.sendOnboardingEmailIfNeeded({ ...c } as Customer).catch((e: any) => this.log.warn(`Onboarding mail for ${c.id} failed: ${e?.message || e}`));
      return { plan: plan.id, onboarding: true, onboardingUrl: onboardingUrlFor(c) };
    }
    // No onboarding for this service: activate now and start the month cycle today.
    c.status = CustomerStatus.ACTIVE;
    if (!c.actDate) c.actDate = nowStampInTz();
    await this.customers.save(c);
    await this.projects.ensureMonths(c.id);
    await this.layers.syncForCustomer(c.id);
    return { plan: plan.id, onboarding: false, onboardingUrl: null };
  }
}
