import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Project } from '../projects/project.entity';
import { Customer, CustomerStatus } from '../customers/customer.entity';
import { SERVICE_PLANS, checkServices, mirrorOf, planById } from '../portal/service-plans';
import { BACKLINK_PLANS, GUEST_POST_LAYERS, isBacklinkLayer, layerAllowed } from './backlink-plan';
import { LAYER_STATUSES, ProjectLayer } from './project-layer.entity';
import { BillingGateService } from '../billing/billing-gate.service';
import { BUILT_LAYERS, LAYER_REGISTRY, LayerDef, SECTION_LABELS } from './layers.registry';

const DAY_MS = 24 * 60 * 60 * 1000;
const CHUNK = 400;

// scheduled date = month start + (day - 1); null = on demand.
export function layerDate(monthStart: string | null, day: number | null): string | null {
  if (!monthStart || day == null) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(monthStart);
  if (!m) return null;
  const ms = Date.UTC(+m[1], +m[2] - 1, +m[3]) + (day - 1) * DAY_MS;
  return new Date(ms).toISOString().slice(0, 10);
}

export function appliesToMonth(def: LayerDef, monthIndex: number): boolean {
  return monthIndex >= def.fromMonth && monthIndex <= def.toMonth;
}

@Injectable()
export class LayersService {
  constructor(
    @InjectRepository(ProjectLayer)
    private readonly repo: Repository<ProjectLayer>,
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
    @InjectRepository(Customer)
    private readonly customerRepo: Repository<Customer>,
    private readonly billing: BillingGateService,
  ) {}

  // ---- Backlinks plan (Layers 30-55): the Admin chooses Business Profile, one Guest Post Layer (31-36) or a Backlinks plan (1000 / 750 / 500 / 250) ----
  // Is the account on hold (Admin)? A held account shows no Layers and no bills.
  async holdOf(customerId: string): Promise<{ on: boolean; since: string | null; note: string | null }> {
    const c = await this.customerRepo.findOne({ where: { id: customerId } });
    return { on: c?.status === CustomerStatus.PAUSED, since: c?.holdSince ?? null, note: c?.holdNote ?? null };
  }

  async getBacklinkPlan(customerId: string) {
    const c = await this.customerRepo.findOne({ where: { id: customerId } });
    if (!c) throw new NotFoundException('Customer not found');
    return { plan: c.backlinkPlan ?? null, guestPostLayer: c.guestPostLayer ?? null, service: c.servicePlan ?? null, services: c.extraServices ?? [], hidden: c.hiddenLayers ?? [] };
  }

  async setBacklinkPlan(customerId: string, body: { plan?: string | null; guestPostLayer?: number | null }) {
    const c = await this.customerRepo.findOne({ where: { id: customerId } });
    if (!c) throw new NotFoundException('Customer not found');
    const plan = body?.plan ? String(body.plan) : null;
    if (plan && !(BACKLINK_PLANS as readonly string[]).includes(plan)) throw new BadRequestException('plan must be one of: ' + BACKLINK_PLANS.join(', '));
    let gl: number | null = null;
    if (plan === 'guest_post') {
      gl = Number(body?.guestPostLayer);
      if (!(GUEST_POST_LAYERS as readonly number[]).includes(gl)) throw new BadRequestException('Choose exactly one Guest Post Layer: 31 (10 sites), 32 (20), 33 (30), 34 (50), 35 (5) or 36 (International 10).');
    }
    c.backlinkPlan = plan; c.guestPostLayer = gl;
    // Keep the service in step when it is a backlink service (SEO and GMB services are left alone: the backlink plan is an add-on there).
    const cur = planById(c.servicePlan);
    if (cur?.group === 'backlinks') c.servicePlan = cur.backlinkPlan === plan && cur.guestPostLayer === gl ? cur.id : SERVICE_PLANS.find((p) => p.backlinkPlan === plan && p.guestPostLayer === gl)?.id ?? null; // every Guest Post plan has its own Layer: the chosen one stays
    await this.customerRepo.save(c);
    await this.syncForCustomer(customerId);
    return { plan, guestPostLayer: gl };
  }

  // Admin: set the customer's service (ACT Account Registration). The plan fields follow from it and the Layer schedule is re-synced.
  // An empty value clears the service (the customer is then treated like an older customer: Layers 1-29 plus whatever backlink plan is set).
  async setServicePlan(customerId: string, planId?: string | null) {
    const c = await this.customerRepo.findOne({ where: { id: customerId } });
    if (!c) throw new NotFoundException('Customer not found');
    const id = planId ? String(planId) : null;
    const plan = id ? planById(id) : null;
    if (id && !plan) throw new BadRequestException('Choose one of the listed services.');
    c.servicePlan = plan ? plan.id : null;
    c.extraServices = null;
    if (plan) { c.backlinkPlan = plan.backlinkPlan; c.guestPostLayer = plan.guestPostLayer; }
    await this.customerRepo.save(c);
    await this.syncForCustomer(customerId);
    return { servicePlan: c.servicePlan, extraServices: c.extraServices, backlinkPlan: c.backlinkPlan, guestPostLayer: c.guestPostLayer };
  }

  // Admin: the customer's services (one or several). The first is the main service; the Layers of all of them open. Empty = no service chosen.
  async setServices(customerId: string, ids?: unknown[] | null) {
    const c = await this.customerRepo.findOne({ where: { id: customerId } });
    if (!c) throw new NotFoundException('Customer not found');
    const { list, error } = checkServices(Array.isArray(ids) ? ids : []);
    if (error) throw new BadRequestException(error);
    const [main, ...rest] = list;
    c.servicePlan = main ? main.id : null;
    c.extraServices = rest.length ? rest.map((p) => p.id) : null;
    if (main) { const m = mirrorOf(list); c.backlinkPlan = m.backlinkPlan; c.guestPostLayer = m.guestPostLayer; }
    await this.customerRepo.save(c);
    await this.syncForCustomer(customerId);
    return { servicePlan: c.servicePlan, extraServices: c.extraServices, backlinkPlan: c.backlinkPlan, guestPostLayer: c.guestPostLayer };
  }

  // Admin: Layers hidden from this customer's panel (Layers 1-3 too). The Admin panel still shows them.
  async setHiddenLayers(customerId: string, layers?: unknown[] | null) {
    const c = await this.customerRepo.findOne({ where: { id: customerId } });
    if (!c) throw new NotFoundException('Customer not found');
    const nums = [...new Set((Array.isArray(layers) ? layers : []).map((x) => Number(x)))];
    if (nums.some((n) => !Number.isInteger(n) || n < 1 || n > 99)) throw new BadRequestException('Layers must be whole numbers from 1 to 99.');
    c.hiddenLayers = nums.length ? nums.sort((a, b) => a - b) : null;
    await this.customerRepo.save(c);
    return { hiddenLayers: c.hiddenLayers ?? [] };
  }

  // True when this customer's plan allows the Layer (Layers outside 30-60 always).
  async layerSelected(customerId: string, layerNo: number): Promise<boolean> {
    if (!isBacklinkLayer(layerNo)) return true;
    const p = await this.getBacklinkPlan(customerId);
    return layerAllowed(p.plan, p.guestPostLayer, layerNo, p.service, p);
  }

  registry() {
    return LAYER_REGISTRY.map((d) => ({
      layer: d.layer,
      key: d.key,
      name: d.name,
      section: d.section,
      sectionLabel: SECTION_LABELS[d.section] || d.section,
      subsection: d.subsection,
      visibility: d.visibility,
      dayLabel: d.dayLabel,
      day: d.day,
      fromMonth: d.fromMonth,
      toMonth: d.toMonth,
      expected: d.expected,
      built: BUILT_LAYERS.includes(d.layer),
    }));
  }

  // Creates the missing Layer rows for the customer's months and corrects the
  // scheduled date of rows whose month dates moved (a changed ACT date).
  // Rows a person already moved on (in_progress / done / blocked) keep their
  // status. Idempotent.
  async syncForCustomer(customerId: string, projects?: Project[]): Promise<number> {
    const months = projects ?? (await this.projectRepo.find({ where: { customerId } }));
    if (!months.length) return 0;
    const rows = await this.repo.find({ where: { customerId } });
    const plan = await this.getBacklinkPlan(customerId).catch(() => ({ plan: null, guestPostLayer: null, service: null as string | null, services: [] as string[], hidden: [] as number[] }));
    const byKey = new Map(rows.map((r) => [r.projectId + ':' + r.layerNo, r]));
    const toSave: ProjectLayer[] = [];
    for (const p of months) {
      for (const def of LAYER_REGISTRY) {
        const date = layerDate(p.monthStartDate, def.day);
        const applies = appliesToMonth(def, p.monthIndex) && layerAllowed(plan.plan, plan.guestPostLayer, def.layer, plan.service, plan);
        const found = byKey.get(p.id + ':' + def.layer);
        if (!found) {
          toSave.push(
            this.repo.create({
              customerId,
              projectId: p.id,
              monthIndex: p.monthIndex,
              layerNo: def.layer,
              scheduledDate: date,
              status: applies ? 'pending' : 'not_applicable',
              completedAt: null,
            }),
          );
          continue;
        }
        let changed = false;
        if (found.scheduledDate !== date) {
          found.scheduledDate = date;
          changed = true;
        }
        if (found.monthIndex !== p.monthIndex) {
          found.monthIndex = p.monthIndex;
          changed = true;
        }
        if (found.status === 'pending' && !applies) {
          found.status = 'not_applicable';
          changed = true;
        } else if (found.status === 'not_applicable' && applies) {
          found.status = 'pending';
          changed = true;
        }
        if (changed) toSave.push(found);
      }
    }
    for (let i = 0; i < toSave.length; i += CHUNK) {
      await this.repo.save(toSave.slice(i, i + CHUNK));
    }
    return toSave.length;
  }

  // Cheap guard used by ProjectsService: sync only when the month dates
  // changed or rows are missing (e.g. the registry grew).
  async syncIfNeeded(customerId: string, projects: Project[], datesChanged: boolean): Promise<void> {
    if (!projects.length) return;
    if (!datesChanged) {
      const have = await this.repo.count({ where: { customerId } });
      if (have >= projects.length * LAYER_REGISTRY.length) return;
    }
    await this.syncForCustomer(customerId, projects);
  }

  // Rows joined with the registry. month = 'M3' or '3'; omitted = all months.
  async listForCustomer(customerId: string, month?: string) {
    const projects = await this.projectRepo.find({ where: { customerId }, order: { monthIndex: 'ASC' } });
    if (!projects.length) return [];
    await this.syncIfNeeded(customerId, projects, false);
    let idx: number | null = null;
    if (month) {
      const n = parseInt(String(month).replace(/^m/i, ''), 10);
      if (!isNaN(n)) idx = n;
    }
    const rows = await this.repo.find({
      where: idx == null ? { customerId } : { customerId, monthIndex: idx },
      order: { monthIndex: 'ASC', layerNo: 'ASC' },
    });
    const plan = await this.getBacklinkPlan(customerId).catch(() => ({ plan: null, guestPostLayer: null, service: null as string | null, services: [] as string[], hidden: [] as number[] }));
    const codes = new Map(projects.map((p) => [p.id, p.monthCode]));
    const defs = new Map(LAYER_REGISTRY.map((d) => [d.layer, d]));
    // Layers 1-3 (profile, settings, pages) are the customer's own data and are the same in every month: a month whose
    // Layer 1-3 row has not been touched (still pending) shows M0's status until someone edits that month.
    const m0 = new Map<number, ProjectLayer>();
    if (rows.some((r) => r.monthIndex > 0 && r.layerNo <= 3)) {
      const base = idx == null || idx === 0 ? rows.filter((r) => r.monthIndex === 0) : await this.repo.find({ where: { customerId, monthIndex: 0 } });
      base.filter((r) => r.layerNo <= 3).forEach((r) => m0.set(r.layerNo, r));
    }
    const out: any[] = [];
    for (const r of rows) {
      const d = defs.get(r.layerNo);
      if (!d) continue;
      const base = r.layerNo <= 3 && r.monthIndex > 0 && r.status === 'pending' ? m0.get(r.layerNo) : undefined;
      const inherited = !!base && base.status !== 'pending' && base.status !== 'not_applicable';
      out.push({
        id: r.id,
        projectId: r.projectId,
        monthIndex: r.monthIndex,
        monthCode: codes.get(r.projectId) || 'M' + r.monthIndex,
        layer: d.layer,
        name: d.name,
        section: d.section,
        sectionLabel: SECTION_LABELS[d.section] || d.section,
        subsection: d.subsection,
        visibility: d.visibility,
        dayLabel: d.dayLabel,
        fromMonth: d.fromMonth,
        toMonth: d.toMonth,
        scheduledDate: r.scheduledDate,
        applicable: appliesToMonth(d, r.monthIndex) && layerAllowed(plan.plan, plan.guestPostLayer, d.layer, plan.service, plan),
        // Layers 30-60 the Admin did not choose for this customer are not shown at all.
        planHidden: !layerAllowed(plan.plan, plan.guestPostLayer, d.layer, plan.service, plan),
        // Hidden by the Admin from this customer's panel (the Admin panel still lists it).
        hiddenFromCustomer: plan.hidden.includes(d.layer),
        status: inherited ? base!.status : r.status,
        completedAt: inherited ? base!.completedAt : r.completedAt,
        inheritedFromM0: inherited,
        built: BUILT_LAYERS.includes(d.layer),
        expected: d.expected,
      });
    }
    return out;
  }

  // Layer rows scheduled on a date that are still open (used by the automation tick).
  // A month still waiting for payment (billing rule) is skipped: nothing runs automatically until its bill is Paid / Partially paid.
  async dueRows(layerNo: number, date: string) {
    const rows = await this.repo.find({ where: { layerNo, scheduledDate: date, status: In(['pending', 'in_progress']) } });
    const seen = new Map<string, boolean>();
    const out: ProjectLayer[] = [];
    for (const r of rows) {
      const key = r.customerId + ':' + r.monthIndex;
      if (!seen.has(key)) seen.set(key, await this.billing.isOpen(r.customerId, r.monthIndex));
      if (seen.get(key)) out.push(r);
    }
    return out;
  }

  // Callbacks run whenever a Layer row is set to done from code (used by Layer 11 to consolidate right after Layers 4-10).
  private readonly doneHooks: Array<(customerId: string, monthIndex: number, layerNo: number) => Promise<void>> = [];
  onDone(fn: (customerId: string, monthIndex: number, layerNo: number) => Promise<void>) {
    this.doneHooks.push(fn);
  }

  // Sets one Layer row of a month from code (e.g. Layer 4 -> done when its table is complete).
  // A 'done' call also runs the done hooks every time (the table may have been edited since), after the row is saved.
  async setByMonth(customerId: string, monthIndex: number, layerNo: number, status: string) {
    const row = await this.repo.findOne({ where: { customerId, monthIndex, layerNo } });
    if (!row || row.status === 'not_applicable') return;
    if (row.status !== status) {
      row.status = status;
      row.completedAt = status === 'done' ? new Date() : null;
      await this.repo.save(row);
    }
    if (status === 'done') {
      for (const fn of this.doneHooks) {
        try { await fn(customerId, monthIndex, layerNo); } catch { /* a hook never blocks the Layer itself */ }
      }
    }
  }

  // Pending -> in progress only (never overwrites a status a person or the Layer itself already set).
  async markInProgress(customerId: string, monthIndex: number, layerNo: number) {
    const row = await this.repo.findOne({ where: { customerId, monthIndex, layerNo } });
    if (!row || row.status !== 'pending') return;
    row.status = 'in_progress';
    await this.repo.save(row);
  }

  async setStatus(customerId: string, id: string, status: string) {
    if (!(LAYER_STATUSES as readonly string[]).includes(status)) {
      throw new BadRequestException('status must be one of: ' + LAYER_STATUSES.join(', '));
    }
    const row = await this.repo.findOne({ where: { id, customerId } });
    if (!row) throw new NotFoundException('Layer row not found for this customer');
    row.status = status;
    row.completedAt = status === 'done' ? new Date() : null;
    return this.repo.save(row);
  }

  removeByCustomer(customerId: string) {
    return this.repo.delete({ customerId });
  }
}
