import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Observable, from, of } from 'rxjs';
import { mergeMap } from 'rxjs/operators';
import { Repository } from 'typeorm';
import { Customer } from '../customers/customer.entity';
import { Project } from '../projects/project.entity';
import { todayInTz } from '../projects/month-cycle';
import { BillingGateService } from './billing-gate.service';

// Customer-panel reads (x-api-key, addressed by WP user id): Layers 4+ and their reports. A locked month answers with the "Awaiting payment"
// message instead of its data. Layers 1-3 (the customer's own profile), pages and the bills themselves are never locked.
const GATED = /^\/api\/v1\/wp-sync\/customers\/([^/?]+)\/(?:layers\/(\d+)|audits|consolidated|research-publish)(?:[/?]|$)/;

@Injectable()
export class BillingGateInterceptor implements NestInterceptor {
  private readonly log = new Logger('BillingGate');
  constructor(
    private readonly gate: BillingGateService,
    @InjectRepository(Customer) private readonly customers: Repository<Customer>,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
  ) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest();
    const m = typeof req?.originalUrl === 'string' ? GATED.exec(req.originalUrl) : null;
    if (!m || (m[2] !== undefined && Number(m[2]) <= 3)) return next.handle();
    return from(this.decide(decodeURIComponent(m[1]), m[2] ? Number(m[2]) : undefined, req.query?.month)).pipe(mergeMap((locked) => (locked ? of(locked) : next.handle())));
  }

  // The locked answer, or null when the month is open (or anything goes wrong: a failed check never blanks the panel).
  private async decide(wpUserId: string, layer: number | undefined, month: unknown): Promise<unknown | null> {
    try {
      const c = await this.customers.findOne({ where: { wpUserId } });
      if (!c) return null;
      const all = await this.projects.find({ where: { customerId: c.id }, order: { monthIndex: 'ASC' } });
      if (!all.length) return null;
      const asked = month ? all.find((p) => p.monthCode.toLowerCase() === String(month).toLowerCase() || String(p.monthIndex) === String(month).replace(/^m/i, '')) : undefined;
      const today = todayInTz();
      const cur = asked || all.find((p) => p.monthStartDate && p.monthEndDate && p.monthStartDate <= today && today <= p.monthEndDate) || all[0];
      const s = await this.gate.state(c.id, cur.monthIndex);
      return s.open ? null : this.gate.lockedPayload(s, layer);
    } catch (e: any) {
      this.log.warn(`gate check failed (panel left open): ${e?.message || e}`);
      return null;
    }
  }
}
