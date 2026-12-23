import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { Injectable, Module, OnModuleInit } from '@nestjs/common';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

// Stray errors the Engine caught instead of crashing (newest last, at most 20). Read by GET api/v1/health/diag (admin only).
export const recentErrors: { at: string; kind: string; message: string }[] = [];
export function rememberError(kind: string, e: any): void {
  recentErrors.push({ at: new Date().toISOString(), kind, message: String((e && (e.stack || e.message)) || e).slice(0, 600) });
  if (recentErrors.length > 20) recentErrors.shift();
  console.error(`[${kind}]`, e);
}

export const counters = { requests: 0 };
// Set once this start has its row: writes WHY the Engine is going down (e.g. 'start-failed' + the error text) into that row, so the next
// death names its own cause on GET api/v1/health/diag even when the hosting log is not at hand.
let fatalWriter: ((kind: string, text: string) => Promise<void>) | null = null;
export async function recordFatal(kind: string, e: any): Promise<void> {
  const text = String((e && (e.stack || e.message)) || e).slice(0, 590);
  console.error(`[${kind}]`, e);
  if (!fatalWriter) return;
  try { await Promise.race([fatalWriter(kind, text), new Promise<void>((r) => setTimeout(r, 2000))]); } catch { /* best effort */ }
}
// Last words in the hosting log: any exit of this process (also process.exit) says its code and how long it had run.
process.on('exit', (code) => { console.error(`[exit] code ${code} after ${Math.round(process.uptime())}s, rss ${Math.round(process.memoryUsage().rss / 1048576)} MB`); });
// Requests being served right now and the highest memory seen (sampled every second). Written with every heartbeat, so after a sudden kill
// the row of the dead process names what it was doing and how much memory it held at the end.
export const inflight = new Map<number, { m: string; p: string; at: number }>();
export const peak = { rssMb: 0 };
let reqSeq = 0;
export function trackRequest(req: any, res: any): void {
  const id = ++reqSeq; const p = String(req.originalUrl || req.url || '').replace(/\?.*$/, '').slice(0, 120);
  inflight.set(id, { m: String(req.method), p, at: Date.now() });
  const done = () => { inflight.delete(id); };
  res.once('close', done); res.once('finish', done);
}
const sampler = setInterval(() => { const mb = Math.round(process.memoryUsage().rss / 1048576); if (mb > peak.rssMb) peak.rssMb = mb; }, 1000); sampler.unref();
export function inflightText(): string {
  const now = Date.now();
  return [...inflight.values()].slice(-6).map((x) => `${x.m} ${x.p} ${Math.round((now - x.at) / 1000)}s`).join(' | ').slice(0, 580);
}

// One row per Engine start. The row is refreshed every 10 seconds, so after a restart the PREVIOUS row shows when the old process
// stopped answering, how much memory it held and how many requests it had served; a stop signal from the hosting is written too.
@Entity('engine_boots')
export class EngineBoot {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'datetime', precision: 3 }) startedAt: Date;
  @Column({ type: 'datetime', precision: 3 }) lastBeatAt: Date;
  @Column({ type: 'int', default: 0 }) rssMb: number;
  @Column({ type: 'int', default: 0 }) requests: number;
  @Column({ type: 'varchar', length: 20, nullable: true }) endedBy: string | null;
  @Column({ type: 'varchar', length: 20, default: '' }) node: string;
  @Column({ type: 'int', default: 0 }) peakMb: number;
  @Column({ type: 'varchar', length: 600, nullable: true }) busyWith: string | null;
}

@Injectable()
export class DiagService implements OnModuleInit {
  private id: string | null = null;
  constructor(@InjectRepository(EngineBoot) private readonly repo: Repository<EngineBoot>) {}

  async onModuleInit() {
    try {
      const b = await this.repo.save(this.repo.create({ startedAt: new Date(), lastBeatAt: new Date(), rssMb: Math.round(process.memoryUsage().rss / 1048576), requests: 0, endedBy: null, node: process.version }));
      this.id = b.id;
      const id = b.id;
      fatalWriter = async (kind, text) => { await this.repo.update(id, { lastBeatAt: new Date(), requests: counters.requests, endedBy: kind.slice(0, 20), busyWith: text.slice(0, 600) }); };
      const all = await this.repo.find({ order: { startedAt: 'DESC' } });
      if (all.length > 40) await this.repo.remove(all.slice(40));
    } catch (e) { console.warn('diag: could not record the start', (e as Error).message); }
    const t = setInterval(() => { void this.beat(); }, 3000); t.unref();
    for (const sig of ['SIGTERM', 'SIGINT'] as const) {
      process.once(sig, () => { void this.end(sig).finally(() => process.exit(0)); setTimeout(() => process.exit(0), 1500).unref(); });
    }
  }

  private async beat() {
    if (!this.id) return;
    try { await this.repo.update(this.id, { lastBeatAt: new Date(), rssMb: Math.round(process.memoryUsage().rss / 1048576), peakMb: peak.rssMb, busyWith: inflightText() || null, requests: counters.requests }); } catch { /* best effort */ }
  }

  private async end(sig: string) {
    if (!this.id) return;
    try { await this.repo.update(this.id, { lastBeatAt: new Date(), requests: counters.requests, endedBy: sig }); } catch { /* best effort */ }
  }

  async recent(n = 15) {
    const rows = await this.repo.find({ order: { startedAt: 'DESC' }, take: n });
    return rows.map((r) => ({
      startedAt: r.startedAt, lastBeatAt: r.lastBeatAt,
      ranSeconds: Math.round((new Date(r.lastBeatAt).getTime() - new Date(r.startedAt).getTime()) / 1000),
      rssMb: r.rssMb, peakMb: r.peakMb, busyWhenLastSeen: r.busyWith, requests: r.requests, endedBy: r.endedBy ?? 'no stop signal (killed or still running)', node: r.node,
    }));
  }
}

@Module({ imports: [TypeOrmModule.forFeature([EngineBoot])], providers: [DiagService], exports: [DiagService] })
export class DiagModule {}
