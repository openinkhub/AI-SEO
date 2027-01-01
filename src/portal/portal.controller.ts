import { BillingGateService } from '../billing/billing-gate.service';
import { timingSafeEqual } from 'crypto';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LayersService } from '../layers/layers.service';
import { Project } from '../projects/project.entity';
import { todayInTz } from '../projects/month-cycle';
import { BadRequestException, Body, Controller, ForbiddenException, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CustomerAccountsService } from './customer-accounts.service';
import { CustomerAuthGuard } from './customer-auth.guard';
import { SignupService } from './signup.service';
import { PlanService } from './plan.service';
import { TurnstileService } from './turnstile.service';
import { PasswordService } from './password.service';

// Admin: import / list customer sign-in accounts. The file arrives as one base64 field (Hostinger's edge limits the number of values in a body).
@UseGuards(JwtAuthGuard)
@Controller('api/v1/customer-accounts')
export class CustomerAccountsAdminController {
  constructor(private readonly service: CustomerAccountsService, private readonly plans: PlanService) {}

  private admin(req: any) { if (req.user?.role !== 'admin') throw new ForbiddenException('Only an admin can manage customer logins.'); }

  @Post('import')
  import(@Req() req: any, @Body() body: { data?: string; force?: boolean }) {
    this.admin(req);
    if (!body?.data || typeof body.data !== 'string') throw new BadRequestException('data (the .sql file, base64) is required.');
    if (body.data.length > 6_000_000) throw new BadRequestException('File is too large.');
    return this.service.importSql(Buffer.from(body.data, 'base64').toString('utf8'), !!body.force);
  }

  @Get()
  list(@Req() req: any) { this.admin(req); return this.service.list(); }

  // Put an account on hold (a one-month service is over, or an SEO service stopped): no further bill, no Layers for the customer, nothing runs.
  @Post(':customerId/hold')
  hold(@Req() req: any, @Param('customerId') customerId: string, @Body() body: { note?: string }) { this.admin(req); return this.plans.hold(customerId, body?.note); }

  // Resume it: the first month that had not started yet starts today and the later months follow.
  @Post(':customerId/resume')
  resume(@Req() req: any, @Param('customerId') customerId: string) { this.admin(req); return this.plans.resume(customerId); }
}

// Customer panel API (separate token): sign in and read the signed-in customer.
@Controller('api/v1/portal')
export class PortalController {
  constructor(
    private readonly service: CustomerAccountsService,
    private readonly layers: LayersService,
    private readonly signup: SignupService,
    private readonly plans: PlanService,
    private readonly turnstile: TurnstileService,
    private readonly billing: BillingGateService,
    private readonly passwords: PasswordService,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
  ) {}

  // Only the customer panel server (it proves it with the shared key) may name the visitor's address and pass the bot-check answer.
  private fromPanel(req: any): boolean {
    const key = process.env.WP_ENGINE_API_KEY || '';
    const got = String(req.headers?.['x-api-key'] ?? '');
    return !!key && got.length === key.length && timingSafeEqual(Buffer.from(got), Buffer.from(key));
  }

  @Post('login')
  async login(@Req() req: any, @Body() body: { identifier?: string; password?: string; clientIp?: string; cfToken?: string; skipCheck?: boolean }) {
    const panel = this.fromPanel(req);
    // With the bot check switched on, a sign-in that does not come from the panel server (and so did not pass the check) is refused.
    if (this.turnstile.enabled() && !panel) throw new ForbiddenException('Sign in at portal.openinkhub.cloud.');
    const ip = panel && typeof body?.clientIp === 'string' && body.clientIp.trim() ? body.clientIp.trim().slice(0, 64) : String(req.ip || '');
    // skipCheck: the panel signs a visitor in right after a sign-up that has just passed the check (the answer is single-use).
    if (this.turnstile.enabled() && !(panel && body?.skipCheck === true) && !(await this.turnstile.verify(body?.cfToken, ip))) throw new BadRequestException('The security check did not pass. Please reload the page and try again.');
    return this.service.login(String(body?.identifier ?? ''), String(body?.password ?? ''), ip);
  }

  // Public sign-up request (pending customer, login blocked until an admin approves). No token needed.
  @Post('signup')
  async signupRequest(@Req() req: any, @Body() body: any) {
    // Only the customer panel server may create accounts: it proves it with the shared key, and only then is its client IP / browser trusted.
    if (!this.fromPanel(req)) throw new ForbiddenException('Sign-up is only available through portal.openinkhub.cloud.');
    if (this.turnstile.enabled() && !(await this.turnstile.verify(body?.cfToken, typeof body?.clientIp === 'string' ? body.clientIp.trim().slice(0, 64) : undefined))) throw new BadRequestException('The security check did not pass. Please reload the page and try again.');
    return this.signup.request(body);
  }

  private visitorIp(req: any, body: any, panel: boolean) {
    return panel && typeof body?.clientIp === 'string' && body.clientIp.trim() ? body.clientIp.trim().slice(0, 64) : String(req.ip || '');
  }

  // Forgot password: only through the panel server (bot check + visitor address). Always the same answer, whether or not the login exists.
  @Post('password/forgot')
  async forgot(@Req() req: any, @Body() body: { identifier?: string; clientIp?: string; cfToken?: string }) {
    if (!this.fromPanel(req)) throw new ForbiddenException('Use portal.openinkhub.cloud.');
    const ip = this.visitorIp(req, body, true);
    if (this.turnstile.enabled() && !(await this.turnstile.verify(body?.cfToken, ip))) throw new BadRequestException('The security check did not pass. Please try again.');
    const base = (process.env.PANEL_PUBLIC_URL || 'https://portal.openinkhub.cloud').replace(/\/+$/, '');
    return this.passwords.forgot(String(body?.identifier ?? ''), ip, base);
  }

  @Get('password/link')
  async link(@Req() req: any, @Query('token') token?: string) {
    if (!this.fromPanel(req)) throw new ForbiddenException('Use portal.openinkhub.cloud.');
    return { ok: await this.passwords.linkOk(String(token ?? '')) };
  }

  @Post('password/reset')
  reset(@Req() req: any, @Body() body: { token?: string; password?: string; clientIp?: string }) {
    if (!this.fromPanel(req)) throw new ForbiddenException('Use portal.openinkhub.cloud.');
    return this.passwords.reset(String(body?.token ?? ''), String(body?.password ?? ''), this.visitorIp(req, body, true));
  }

  @UseGuards(CustomerAuthGuard)
  @Post('password/change')
  change(@Req() req: any, @Body() body: { current?: string; next?: string }) {
    return this.passwords.change(req.customerId, String(body?.current ?? '').slice(0, 200), String(body?.next ?? '').slice(0, 200));
  }

  @UseGuards(CustomerAuthGuard)
  @Get('plans')
  planList() { return this.plans.catalog(); }

  @UseGuards(CustomerAuthGuard)
  @Post('plan')
  choosePlan(@Req() req: any, @Body() body: { plan?: string; plans?: string[] }) {
    return this.plans.choose(req.customerId, Array.isArray(body?.plans) && body.plans.length ? body.plans.map(String) : [String(body?.plan ?? '')]);
  }

  @UseGuards(CustomerAuthGuard)
  @Get('me')
  me(@Req() req: any) { return this.service.me(req.customerId); }

  // Layers 1-60 for the signed-in customer: one month (?month=M3, default = the current month). Only Layers the customer's
  // plan includes are returned (planHidden and admin-only Layers are never sent).
  @UseGuards(CustomerAuthGuard)
  @Get('layers')
  async layerList(@Req() req: any, @Query('month') month?: string) {
    const id: string = req.customerId;
    const hold = await this.layers.holdOf(id);
    if (hold.on) return { months: [], month: null, layers: [], locked: null, onHold: true, holdNote: hold.note };
    const projects = await this.projects.find({ where: { customerId: id }, order: { monthIndex: 'ASC' } });
    if (!projects.length) return { months: [], month: null, layers: [] };
    const today = todayInTz();
    const asked = month ? projects.find((p) => p.monthCode.toLowerCase() === String(month).toLowerCase()) : undefined;
    // Before the first month starts (it begins the day after activation) show M0; after the last month ends show the last.
    const cur = asked || projects.find((p) => p.monthStartDate && p.monthEndDate && p.monthStartDate <= today && today <= p.monthEndDate) || (projects[0].monthStartDate && today < projects[0].monthStartDate ? projects[0] : projects[projects.length - 1]);
    const rows = await this.layers.listForCustomer(id, cur.monthCode);
    // Billing rule: a month waiting for payment shows every Layer as not started, with the "Awaiting payment" message (Layers 1-3 stay as they are).
    const gate = await this.billing.state(id, cur.monthIndex).catch(() => null);
    const locked = gate && !gate.open ? this.billing.lockedPayload(gate) : null;
    const layers = rows
      .filter((r: any) => r.layer >= 1 && r.layer <= 60 && r.visibility === 'customer' && !r.planHidden && !r.hiddenFromCustomer)
      .map((r: any) => { const hold = !!locked && r.layer > 3; return { layer: r.layer, name: r.name, section: r.section, sectionLabel: r.sectionLabel, subsection: r.subsection, dayLabel: r.dayLabel, scheduledDate: r.scheduledDate, applicable: r.applicable, status: hold ? 'pending' : r.status, completedAt: hold ? null : r.completedAt, built: r.built }; });
    return { months: projects.map((p) => ({ code: p.monthCode, index: p.monthIndex, start: p.monthStartDate, end: p.monthEndDate })), month: cur.monthCode, layers, locked };
  }
}
