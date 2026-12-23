import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import { NetworkCall } from './network-call.entity';
import { CallGate, Decision, dayOf, decide, setCallGate } from './call-limit';

// Keeps the day's count of every network call (see call-limit.ts) and hands it to callSite() through the gate.
@Injectable()
export class CallLimitService implements CallGate, OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('CallLimit');
  private cleaned = '';
  private timer?: NodeJS.Timeout;

  constructor(@InjectRepository(NetworkCall) private readonly repo: Repository<NetworkCall>) {}

  onModuleInit() {
    setCallGate(this);
    if ((process.env.NETWORK_DAILY_LIMIT || '').toLowerCase() === 'off') this.log.warn('The one-call-a-day network limit is switched off (NETWORK_DAILY_LIMIT=off).');
    this.timer = setInterval(() => void this.clean().catch(() => undefined), 6 * 3600 * 1000);
    this.timer.unref();
  }
  onModuleDestroy() { setCallGate(null); if (this.timer) clearInterval(this.timer); }

  async check(site: string, type: string, subject: string): Promise<Decision> {
    const row = await this.repo.findOne({ where: { site, type, subject, day: dayOf() } });
    return decide(row, type);
  }

  async record(site: string, type: string, subject: string, outcome: 'done' | 'failed', http: number): Promise<void> {
    const day = dayOf();
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        let row = await this.repo.findOne({ where: { site, type, subject, day } });
        if (!row) row = this.repo.create({ site, type, subject, day, done: 0, tries: 0, http: 0 });
        if (outcome === 'done') row.done += 1; else row.tries += 1;
        row.http = http;
        await this.repo.save(row);
        return;
      } catch (e: any) { if (attempt === 1) this.log.warn(`could not record the call: ${e.message}`); }
    }
  }

  // Rows of earlier days are not needed (only today counts); keep 3 days for the admin's questions.
  async clean() {
    const today = dayOf();
    if (this.cleaned === today) return;
    const old = dayOf(new Date(Date.now() - 3 * 86400000));
    await this.repo.delete({ day: LessThan(old) });
    this.cleaned = today;
  }

  // Today's counts, for the admin.
  async today() {
    const rows = await this.repo.find({ where: { day: dayOf() } });
    const by = new Map<string, { type: string; calls: number; failed: number; sites: Set<string> }>();
    for (const r of rows) {
      const x = by.get(r.type) || { type: r.type, calls: 0, failed: 0, sites: new Set<string>() };
      x.calls += r.done; x.failed += r.tries; x.sites.add(r.site); by.set(r.type, x);
    }
    return { day: dayOf(), on: (process.env.NETWORK_DAILY_LIMIT || '').toLowerCase() !== 'off', types: [...by.values()].map((x) => ({ type: x.type, calls: x.calls, failedTries: x.failed, sites: x.sites.size })).sort((a, b) => a.type.localeCompare(b.type)) };
  }
}
