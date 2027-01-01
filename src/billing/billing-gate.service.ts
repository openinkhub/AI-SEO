import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Customer, CustomerStatus } from '../customers/customer.entity';
import { Project } from '../projects/project.entity';
import { todayInTz } from '../projects/month-cycle';
import { billOf } from '../portal/service-plans';
import { BillingGate } from './billing-gate.entity';
import { Invoice } from './invoice.entity';
import { onOnboardingComplete } from '../onboarding/completion-hooks';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
const money = (n: number) => '\u20b9' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const DRAFT_DAYS_AHEAD = 7;

export type GateReason = 'off' | 'grandfathered' | 'paid' | 'partial' | 'unpaid' | 'no-bill' | 'no-month' | 'on-hold';
export interface MonthGate { monthIndex: number; monthCode: string; open: boolean; reason: GateReason; invoice: Invoice | null }

// Billing rule (decided 2026-12-27): a month's Layers are active only when that month's bill is Paid or Partially paid (amount above 0).
// A month with no bill, or an Unpaid one, is locked: the customer panel shows "Awaiting payment" and the Engine's automatic work skips it.
// The Admin can still open the month and edit the bill or any Layer. Months that had already started when the rule went live, and the
// months of customers created before it, are grandfathered (open).
@Injectable()
export class BillingGateService implements OnApplicationBootstrap {
  private readonly log = new Logger('BillingGate');
  private gateRow: BillingGate | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    @InjectRepository(BillingGate) private readonly gates: Repository<BillingGate>,
    @InjectRepository(Invoice) private readonly invoices: Repository<Invoice>,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    @InjectRepository(Customer) private readonly customers: Repository<Customer>,
  ) {
    // The month-cycle bill is created together with the account (when onboarding is complete); the hourly sweep covers the rest.
    onOnboardingComplete('billing-draft', async (customerId) => { await this.ensureDrafts(customerId); });
  }

  async onApplicationBootstrap() {
    try { await this.gate(); } catch (e: any) { this.log.warn(`could not read the gate start: ${e?.message || e}`); }
    // Hourly: make sure a draft bill exists for every month that is about to start (the admin then fills in the amount).
    this.timer = setInterval(() => void this.sweepDrafts().catch((e) => this.log.warn(`draft sweep: ${e?.message || e}`)), 60 * 60 * 1000);
    this.timer.unref();
    void this.sweepDrafts().catch(() => undefined);
  }

  // The start of the rule, created on the first start after this feature is deployed.
  private async gate(): Promise<BillingGate> {
    if (this.gateRow) return this.gateRow;
    let row = await this.gates.findOne({ where: { id: 'gate' } });
    if (!row) { row = await this.gates.save(this.gates.create({ id: 'gate', startedOn: todayInTz(), startedAt: new Date() })); this.log.log(`billing rule live from ${row.startedOn}`); }
    this.gateRow = row;
    return row;
  }

  private static counts(i: Invoice): boolean { return i.status === 'paid' || (i.status === 'partial' && Number(i.amountPaid) > 0); }

  /** Is this month open for the customer? Never throws: an unreadable state counts as open (a database glitch must not blank every panel). */
  async state(customerId: string, monthIndex: number): Promise<MonthGate> {
    const proj = await this.projects.findOne({ where: { customerId, monthIndex } });
    return this.stateOf(customerId, monthIndex, proj);
  }

  private async stateOf(customerId: string, monthIndex: number, proj: Project | null): Promise<MonthGate> {
    const base = { monthIndex, monthCode: proj?.monthCode || 'M' + monthIndex };
    if (!proj) return { ...base, open: true, reason: 'no-month', invoice: null };
    const gate = await this.gate();
    const cust = await this.customers.findOne({ where: { id: customerId } });
    if (!cust) return { ...base, open: true, reason: 'no-month', invoice: null };
    // An account on hold (Admin) shows nothing and nothing runs for it until it is resumed.
    if (cust.status === CustomerStatus.PAUSED) return { ...base, open: false, reason: 'on-hold', invoice: null };
    const old = cust.createdAt && cust.createdAt < gate.startedAt;
    if (old && (!proj.monthStartDate || proj.monthStartDate <= gate.startedOn)) return { ...base, open: true, reason: 'grandfathered', invoice: null };
    const bills = await this.invoices.find({ where: { customerId, monthIndex }, order: { createdAt: 'ASC' } });
    const good = bills.find(BillingGateService.counts);
    if (good) return { ...base, open: true, reason: good.status === 'paid' ? 'paid' : 'partial', invoice: good };
    const shown = bills[0] || null;
    return { ...base, open: false, reason: shown ? 'unpaid' : 'no-bill', invoice: shown };
  }

  async isOpen(customerId: string, monthIndex: number): Promise<boolean> {
    try { return (await this.state(customerId, monthIndex)).open; } catch (e: any) { this.log.warn(`gate check failed (treated as open): ${e?.message || e}`); return true; }
  }

  /** Every month of the customer with its state (Admin > Billing). */
  async states(customerId: string): Promise<Array<{ monthCode: string; monthIndex: number; open: boolean; reason: GateReason; invoiceNo: string | null }>> {
    const projs = await this.projects.find({ where: { customerId }, order: { monthIndex: 'ASC' } });
    const out = [];
    for (const p of projs) { const s = await this.stateOf(customerId, p.monthIndex, p); out.push({ monthCode: s.monthCode, monthIndex: s.monthIndex, open: s.open, reason: s.reason, invoiceNo: s.invoice?.invoiceNo ?? null }); }
    return out;
  }

  /** What the customer panel gets instead of a locked month's data (the panel shows `html`, or `note`). */
  lockedPayload(s: MonthGate, layer?: number) {
    if (s.reason === 'on-hold') {
      const note = 'Your account is on hold. Your Layers and bills appear again as soon as it is resumed. For help write to info@openinkhub.io.';
      return { locked: true, onHold: true, complete: false, layer, month: s.monthCode, total: 0, expected: 0, published: 0, note, html: `<div class="notice"><p><strong>Account on hold.</strong> ${esc(note)}</p></div>`, billing: null };
    }
    const i = s.invoice;
    const note = i
      ? `Month ${s.monthCode} opens after payment. Bill ${i.invoiceNo}: ${money(i.amount)}, paid ${money(i.amountPaid)}, balance ${money(Math.max(0, i.amount - i.amountPaid))}.`
      : `Month ${s.monthCode} opens after payment. Your bill for this month is being prepared.`;
    const html = `<div class="notice"><p><strong>Awaiting payment.</strong> ${esc(note)}</p><p>Your results for this month will appear here as soon as the payment is recorded. For help write to info@openinkhub.io.</p></div>`;
    return {
      locked: true, complete: false, layer, month: s.monthCode, total: 0, expected: 0, published: 0, note, html,
      billing: i ? { invoiceNo: i.invoiceNo, amount: i.amount, amountPaid: i.amountPaid, balance: Math.max(0, i.amount - i.amountPaid), status: i.status } : null,
    };
  }

  /** Draft bills (Unpaid, plan price) for every locked month that starts within a week and has no bill yet. */
  async ensureDrafts(customerId: string): Promise<number> {
    const cust = await this.customers.findOne({ where: { id: customerId } });
    if (!cust || cust.status === CustomerStatus.PAUSED) return 0; // no new bill while the account is on hold
    const projs = await this.projects.find({ where: { customerId }, order: { monthIndex: 'ASC' } });
    const limit = new Date(Date.parse(todayInTz() + 'T00:00:00Z') + DRAFT_DAYS_AHEAD * 86400000).toISOString().slice(0, 10);
    const firstIdx = projs.length ? projs[0].monthIndex : 0;
    let made = 0;
    for (const p of projs) {
      if (!p.monthStartDate || p.monthStartDate > limit) continue;
      const s = await this.stateOf(customerId, p.monthIndex, p);
      if (s.open || s.invoice) continue;
      const invoiceNo = `INV-${cust.wpUserId || customerId.slice(0, 8)}-${p.monthCode || 'M' + p.monthIndex}`;
      if (await this.invoices.findOne({ where: { customerId, invoiceNo } })) continue;
      await this.invoices.save(this.invoices.create({
        customerId, monthIndex: p.monthIndex, monthCode: p.monthCode || 'M' + p.monthIndex, cycleStart: p.monthStartDate, cycleEnd: p.monthEndDate,
        invoiceDate: todayInTz(), invoiceNo, amount: billOf(cust, p.monthIndex === firstIdx), currency: 'INR', status: 'unpaid', amountPaid: 0, paidDate: null,
        fileUrl: null, fileName: null, storageKey: null, storedName: null,
      }));
      made++;
    }
    return made;
  }

  /** After a resume the months moved: unpaid bills take the new dates of their month. */
  async redateUnpaid(customerId: string): Promise<void> {
    const projs = await this.projects.find({ where: { customerId } });
    const bills = await this.invoices.find({ where: { customerId } });
    for (const b of bills) {
      if (b.status !== 'unpaid' || Number(b.amountPaid) > 0) continue;
      const p = projs.find((x) => x.monthIndex === b.monthIndex);
      if (p?.monthStartDate && (b.cycleStart !== p.monthStartDate || b.cycleEnd !== p.monthEndDate)) { b.cycleStart = p.monthStartDate; b.cycleEnd = p.monthEndDate; await this.invoices.save(b); }
    }
  }

  private async sweepDrafts() {
    const all = await this.customers.find({ select: ['id'] as any });
    let n = 0;
    for (const c of all) { try { n += await this.ensureDrafts(c.id); } catch { /* one customer never stops the sweep */ } }
    if (n) this.log.log(`${n} draft bill(s) created`);
  }
}
