import { timingSafeEqual } from 'crypto';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LayersService } from '../layers/layers.service';
import { Project } from '../projects/project.entity';
import { todayInTz } from '../projects/month-cycle';
import { BadRequestException, Body, Controller, ForbiddenException, Get, Post, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CustomerAccountsService } from './customer-accounts.service';
import { CustomerAuthGuard } from './customer-auth.guard';
import { SignupService } from './signup.service';
import { PlanService } from './plan.service';

// Admin: import / list customer sign-in accounts. The file arrives as one base64 field (Hostinger's edge limits the number of values in a body).
@UseGuards(JwtAuthGuard)
@Controller('api/v1/customer-accounts')
export class CustomerAccountsAdminController {
  constructor(private readonly service: CustomerAccountsService) {}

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
}

// Customer panel API (separate token): sign in and read the signed-in customer.
@Controller('api/v1/portal')
export class PortalController {
  constructor(
    private readonly service: CustomerAccountsService,
    private readonly layers: LayersService,
    private readonly signup: SignupService,
    private readonly plans: PlanService,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
  ) {}

  @Post('login')
  login(@Req() req: any, @Body() body: { identifier?: string; password?: string }) {
    return this.service.login(String(body?.identifier ?? ''), String(body?.password ?? ''), String(req.ip || ''));
  }

  // Public sign-up request (pending customer, login blocked until an admin approves). No token needed.
  @Post('signup')
  signupRequest(@Req() req: any, @Body() body: any) {
    // Only the customer panel server may create accounts: it proves it with the shared key, and only then is its client IP / browser trusted.
    const key = process.env.WP_ENGINE_API_KEY || '';
    const got = String(req.headers?.['x-api-key'] ?? '');
    if (!key || got.length !== key.length || !timingSafeEqual(Buffer.from(got), Buffer.from(key))) throw new ForbiddenException('Sign-up is only available through openinkhub.cloud.');
    return this.signup.request(body);
  }

  @UseGuards(CustomerAuthGuard)
  @Get('plans')
  planList() { return this.plans.catalog(); }

  @UseGuards(CustomerAuthGuard)
  @Post('plan')
  choosePlan(@Req() req: any, @Body() body: { plan?: string }) {
    return this.plans.choose(req.customerId, String(body?.plan ?? ''));
  }

  @UseGuards(CustomerAuthGuard)
  @Get('me')
  me(@Req() req: any) { return this.service.me(req.customerId); }

  // Layers 1-59 for the signed-in customer: one month (?month=M3, default = the current month). Only Layers the customer's
  // plan includes are returned (planHidden and admin-only Layers are never sent).
  @UseGuards(CustomerAuthGuard)
  @Get('layers')
  async layerList(@Req() req: any, @Query('month') month?: string) {
    const id: string = req.customerId;
    const projects = await this.projects.find({ where: { customerId: id }, order: { monthIndex: 'ASC' } });
    if (!projects.length) return { months: [], month: null, layers: [] };
    const today = todayInTz();
    const asked = month ? projects.find((p) => p.monthCode.toLowerCase() === String(month).toLowerCase()) : undefined;
    // Before the first month starts (it begins the day after activation) show M0; after the last month ends show the last.
    const cur = asked || projects.find((p) => p.monthStartDate && p.monthEndDate && p.monthStartDate <= today && today <= p.monthEndDate) || (projects[0].monthStartDate && today < projects[0].monthStartDate ? projects[0] : projects[projects.length - 1]);
    const rows = await this.layers.listForCustomer(id, cur.monthCode);
    const layers = rows
      .filter((r: any) => r.layer >= 1 && r.layer <= 59 && r.visibility === 'customer' && !r.planHidden)
      .map((r: any) => ({ layer: r.layer, name: r.name, section: r.section, sectionLabel: r.sectionLabel, subsection: r.subsection, dayLabel: r.dayLabel, scheduledDate: r.scheduledDate, applicable: r.applicable, status: r.status, completedAt: r.completedAt, built: r.built }));
    return { months: projects.map((p) => ({ code: p.monthCode, index: p.monthIndex, start: p.monthStartDate, end: p.monthEndDate })), month: cur.monthCode, layers };
  }
}
