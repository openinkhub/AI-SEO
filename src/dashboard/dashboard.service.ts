import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Customer, CustomerStatus } from '../customers/customer.entity';
import { Invoice } from '../billing/invoice.entity';
import { BillingGateService } from '../billing/billing-gate.service';
import { Project } from '../projects/project.entity';
import { todayInTz } from '../projects/month-cycle';
import { planById } from '../portal/service-plans';

const UPCOMING_DAYS = 45; // look-ahead for the "upcoming bills" list
const LIST_MAX = 12;

type Group = 'seo' | 'others';
interface CustomerRow { id: string; name: string; plan: string; status: string }

const nameOf = (c: Customer) => c.companyName || c.contactEmail || c.id;

// Customers card: SEO = the SEO Basic / Standard / Premium plans. Others = Business Profile, Guest Post, Backlinks, GMB, and customers with no plan
// chosen (decided 2026-12-30).
function classify(c: Customer): { group: Group; plan: string } {
  const p = planById(c.servicePlan);
  if (p) return { group: p.group === 'seo' ? 'seo' : 'others', plan: p.label };
  if (c.backlinkPlan) {
    const names: Record<string, string> = { guest_post: 'Guest Post', business_profile: 'Business Profile Link', backlinks_500: 'Backlinks 500', backlinks_1000: 'Backlinks 1000' };
    return { group: 'others', plan: names[c.backlinkPlan] || c.backlinkPlan };
  }
  return { group: 'others', plan: 'No plan chosen' };
}

// Business Profile, Guest Post and Backlinks 500/1000 are one-time (M0 only): no monthly bills, so they never show under pending or upcoming bills.
// Buying one again later counts as that month's cycle, with its own dates (decided 2026-12-30). GMB, SEO plans and customers with no plan stay monthly.
function isOneTime(c: Customer): boolean {
  const p = planById(c.servicePlan);
  if (p) return p.group === 'backlinks';
  return !!c.backlinkPlan;
}

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(Customer) private readonly customers: Repository<Customer>,
    @InjectRepository(Invoice) private readonly invoices: Repository<Invoice>,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    private readonly gate: BillingGateService,
  ) {}

  async summary(full = false) {
    const max = full ? 5000 : LIST_MAX;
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
    const open = invs.filter((i) => owed(i) > 0 && monthly(i.customerId));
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
      upcoming.push({ customerId: cid, customer: nameOf(c), monthCode: p.monthCode, date: p.monthStartDate as string, amount: b ? Number(b.amount) : (planById(c.servicePlan)?.price ?? null), currency: b?.currency || 'INR', status: b ? b.status : 'no bill yet' });
    }
    upcoming.sort((a, b) => a.date.localeCompare(b.date));

    // ---- pending work for the Admin
    const work: Array<{ type: string; customerId: string; customer: string; text: string }> = [];
    for (const c of custs) {
      if (c.status === CustomerStatus.ONBOARDING) work.push({ type: 'onboarding', customerId: c.id, customer: nameOf(c), text: 'Onboarding not complete: finish the profile or wait for the customer' });
    }
    const liveMonth = new Map<string, Project>();
    for (const p of projs) {
      if (p.monthStartDate && p.monthEndDate && p.monthStartDate <= today && today <= p.monthEndDate) liveMonth.set(p.customerId, p);
    }
    for (const [cid, p] of liveMonth) {
      const c = byId.get(cid);
      if (!c || c.status !== CustomerStatus.ACTIVE || isOneTime(c)) continue;
      let s;
      try { s = await this.gate.state(cid, p.monthIndex); } catch { continue; }
      if (s.reason === 'no-bill') work.push({ type: 'bill', customerId: cid, customer: nameOf(c), text: 'Month ' + p.monthCode + ' has started and has no bill: raise the bill' });
      else if (s.reason === 'unpaid' && s.invoice && !(Number(s.invoice.amount) > 0)) work.push({ type: 'bill', customerId: cid, customer: nameOf(c), text: 'Month ' + p.monthCode + ' bill has no amount: fill it in' });
    }
    for (const i of overdue) {
      const c = byId.get(i.customerId);
      if (c) work.push({ type: 'payment', customerId: i.customerId, customer: nameOf(c), text: 'Bill ' + i.invoiceNo + ' (' + i.monthCode + ') is unpaid: balance ' + owed(i).toLocaleString('en-IN') + ' ' + (i.currency || 'INR') });
    }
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
