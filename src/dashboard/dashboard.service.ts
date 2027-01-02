import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Customer, CustomerStatus } from '../customers/customer.entity';
import { Invoice } from '../billing/invoice.entity';
import { Project } from '../projects/project.entity';
import { ProjectLayer } from '../layers/project-layer.entity';
import { LAYER_REGISTRY } from '../layers/layers.registry';
import { BillingGateService } from '../billing/billing-gate.service';
import { todayInTz } from '../projects/month-cycle';
import { billOf, servicesLabel, servicesOf } from '../portal/service-plans';

const UPCOMING_DAYS = 45; // look-ahead for the "upcoming bills" list
const LIST_MAX = 200; // the dashboard cards scroll, so the lists are long
const TASK_MAX = 400;
const LAYER_NAME = new Map<number, string>(LAYER_REGISTRY.map((d) => [d.layer, d.name]));

type Group = 'seo' | 'others';
interface CustomerRow { id: string; name: string; plan: string; status: string }

const nameOf = (c: Customer) => c.companyName || c.contactEmail || c.id;

// Customers card: SEO = the SEO Basic / Standard / Premium plans. Others = Business Profile, Guest Post, Backlinks, GMB, and customers with no plan
// chosen (decided 2026-12-30).
function classify(c: Customer): { group: Group; plan: string } {
  const all = servicesOf(c);
  if (all.length) return { group: all.some((p) => p.group === 'seo') ? 'seo' : 'others', plan: servicesLabel(c) || all[0].label };
  if (c.backlinkPlan) {
    const names: Record<string, string> = { guest_post: 'Guest Post', business_profile: 'Business Profile Link', backlinks_250: 'Backlinks 250', backlinks_500: 'Backlinks 500', backlinks_750: 'Backlinks 750', backlinks_1000: 'Backlinks 1000' };
    return { group: 'others', plan: names[c.backlinkPlan] || c.backlinkPlan };
  }
  return { group: 'others', plan: 'No plan chosen' };
}

// Business Profile, Guest Post and Backlinks 500/1000 are one-time (M0 only): no monthly bills, so they never show under pending or upcoming bills.
// Buying one again later counts as that month's cycle, with its own dates (decided 2026-12-30). GMB, SEO plans and customers with no plan stay monthly.
function isOneTime(c: Customer): boolean {
  const all = servicesOf(c);
  if (all.length) return all.every((p) => p.group === 'backlinks');
  return !!c.backlinkPlan;
}

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(Customer) private readonly customers: Repository<Customer>,
    @InjectRepository(Invoice) private readonly invoices: Repository<Invoice>,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    @InjectRepository(ProjectLayer) private readonly layerRows: Repository<ProjectLayer>,
    private readonly billing: BillingGateService,
  ) {}

  async summary(full = false) {
    const max = full ? 5000 : LIST_MAX;
    const taskMax = full ? 5000 : TASK_MAX;
    const today = todayInTz();
    const horizon = new Date(Date.parse(today + 'T00:00:00Z') + UPCOMING_DAYS * 86400000).toISOString().slice(0, 10);
    const [custs, invs, projs] = await Promise.all([
      this.customers.find({ order: { companyName: 'ASC' } }),
      this.invoices.find(),
      this.projects.find({ order: { monthIndex: 'ASC' } }),
    ]);
    const byId = new Map(custs.map((c) => [c.id, c]));
    const monthly = (cid: string) => { const c = byId.get(cid); return !!c && !isOneTime(c); };

    // ---- customers card
    const rows: Record<Group, CustomerRow[]> = { seo: [], others: [] };
    const planCounts: Record<string, number> = {};
    const statusCounts: Record<string, number> = { onboarding: 0, active: 0, paused: 0 };
    for (const c of custs) {
      const k = classify(c);
      rows[k.group].push({ id: c.id, name: nameOf(c), plan: k.plan, status: c.status });
      planCounts[k.plan] = (planCounts[k.plan] || 0) + 1;
      statusCounts[c.status] = (statusCounts[c.status] || 0) + 1;
    }

    // ---- pending bills: what is still owed on bills that are not fully paid
    const owed = (i: Invoice) => (i.status === 'paid' ? 0 : Math.max(0, Number(i.amount) - Number(i.amountPaid || 0)));
    // An account on hold has no further pending bill: unpaid bills of months that had not started when it was put on hold are left out.
    const heldBill = (i: Invoice) => { const c = byId.get(i.customerId); return !!c && c.status === CustomerStatus.PAUSED && !!c.holdSince && Number(i.amountPaid || 0) === 0 && !!i.cycleStart && i.cycleStart >= c.holdSince; };
    const open = invs.filter((i) => owed(i) > 0 && monthly(i.customerId) && !heldBill(i));
    const byCurrency: Record<string, number> = {};
    for (const i of open) byCurrency[i.currency || 'INR'] = (byCurrency[i.currency || 'INR'] || 0) + owed(i);
    const overdue = open.filter((i) => i.invoiceDate && i.invoiceDate < today);
    const pendingList = open
      .slice()
      .sort((a, b) => String(a.invoiceDate).localeCompare(String(b.invoiceDate)))
      .slice(0, max)
      .map((i) => ({ customerId: i.customerId, customer: nameOf(byId.get(i.customerId)!), invoiceNo: i.invoiceNo, monthCode: i.monthCode, invoiceDate: i.invoiceDate, balance: owed(i), currency: i.currency || 'INR', status: i.status }));

    // ---- upcoming bills: the next month of each live customer that starts within the look-ahead and is not paid yet
    const invBy = new Map<string, Invoice[]>();
    for (const i of invs) {
      const k = i.customerId + ':' + i.monthIndex;
      const list = invBy.get(k) || [];
      list.push(i);
      invBy.set(k, list);
    }
    const nextOf = new Map<string, Project>();
    for (const p of projs) {
      if (!p.monthStartDate || p.monthStartDate < today || p.monthStartDate > horizon) continue;
      const cur = nextOf.get(p.customerId);
      if (!cur || p.monthStartDate < (cur.monthStartDate as string)) nextOf.set(p.customerId, p);
    }
    const upcoming: Array<{ customerId: string; customer: string; monthCode: string; date: string; amount: number | null; currency: string; status: string }> = [];
    for (const [cid, p] of nextOf) {
      const c = byId.get(cid);
      if (!c || c.status === CustomerStatus.PAUSED || isOneTime(c)) continue;
      const bills = invBy.get(cid + ':' + p.monthIndex) || [];
      if (bills.some((b) => b.status === 'paid')) continue;
      const b = bills[0] || null;
      upcoming.push({ customerId: cid, customer: nameOf(c), monthCode: p.monthCode, date: p.monthStartDate as string, amount: b ? Number(b.amount) : (servicesOf(c).length ? billOf(c, p.monthIndex === 0) : null), currency: b?.currency || 'INR', status: b ? b.status : 'no bill yet' });
    }
    upcoming.sort((a, b) => a.date.localeCompare(b.date));

    // ---- pending work for the Admin (onboarding only: bills and payments are not collected from here, see the bill cards)
    const work: Array<{ type: string; customerId: string; customer: string; text: string }> = [];
    for (const c of custs) {
      if (c.status === CustomerStatus.ONBOARDING) work.push({ type: 'onboarding', customerId: c.id, customer: nameOf(c), text: 'Onboarding not complete: finish the profile or wait for the customer' });
    }
    // ---- Layer tasks: today's (scheduled today) and pending (scheduled up to yesterday, not done). Only accounts that are not on hold and months whose
    // bill is paid (a locked month waits for its bill: it shows under pending bills instead).
    const monthCodeOf = new Map(projs.map((p) => [p.customerId + ':' + p.monthIndex, p.monthCode]));
    const due = await this.layerRows
      .createQueryBuilder('l')
      .where('l.scheduledDate <= :today', { today })
      .andWhere("l.status NOT IN ('done','not_applicable')")
      .getMany();
    const openCache = new Map<string, boolean>();
    const taskToday: any[] = [];
    const taskPending: any[] = [];
    for (const r of due) {
      const c = byId.get(r.customerId);
      if (!c || c.status === CustomerStatus.PAUSED) continue;
      const key = r.customerId + ':' + r.monthIndex;
      if (!openCache.has(key)) openCache.set(key, await this.billing.isOpen(r.customerId, r.monthIndex).catch(() => false));
      if (!openCache.get(key)) continue;
      const row = { customerId: r.customerId, customer: nameOf(c), monthCode: monthCodeOf.get(key) || 'M' + r.monthIndex, layerNo: r.layerNo, task: LAYER_NAME.get(r.layerNo) || 'Layer ' + r.layerNo, status: r.status, date: r.scheduledDate };
      (r.scheduledDate === today ? taskToday : taskPending).push(row);
    }
    taskToday.sort((a, b) => a.customer.localeCompare(b.customer) || a.layerNo - b.layerNo);
    taskPending.sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.customer.localeCompare(b.customer) || a.layerNo - b.layerNo);
    const workCounts: Record<string, number> = {};
    for (const w of work) workCounts[w.type] = (workCounts[w.type] || 0) + 1;

    return {
      today,
      customers: {
        total: custs.length,
        seo: { count: rows.seo.length, list: rows.seo },
        others: { count: rows.others.length, list: rows.others },
        byPlan: planCounts,
        byStatus: statusCounts,
      },
      pendingWork: { total: work.length, byType: workCounts, items: work.slice(0, 30) },
      tasks: { todayCount: taskToday.length, today: taskToday.slice(0, taskMax), pendingCount: taskPending.length, pending: taskPending.slice(0, taskMax) },
      pendingBills: {
        amount: byCurrency['INR'] || 0,
        byCurrency,
        count: open.length,
        customers: new Set(open.map((i) => i.customerId)).size,
        overdueCount: overdue.length,
        list: pendingList,
      },
      upcomingBills: {
        next: upcoming[0]?.date || null,
        count: upcoming.length,
        windowDays: UPCOMING_DAYS,
        list: upcoming.slice(0, max),
      },
    };
  }
}
