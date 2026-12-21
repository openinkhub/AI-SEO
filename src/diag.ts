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
}

@Injectable()
export class DiagService implements OnModuleInit {
  private id: string | null = null;
  constructor(@InjectRepository(EngineBoot) private readonly repo: Repository<EngineBoot>) {}

  async onModuleInit() {
    try {
      const b = await this.repo.save(this.repo.create({ startedAt: new Date(), lastBeatAt: new Date(), rssMb: Math.round(process.memoryUsage().rss / 1048576), requests: 0, endedBy: null, node: process.version }));
      this.id = b.id;
      const all = await this.repo.find({ order: { startedAt: 'DESC' } });
      if (all.length > 40) await this.repo.remove(all.slice(40));
    } catch (e) { console.warn('diag: could not record the start', (e as Error).message); }
    const t = setInterval(() => { void this.beat(); }, 10000); t.unref();
    for (const sig of ['SIGTERM', 'SIGINT'] as const) {
      process.once(sig, () => { void this.end(sig).finally(() => process.exit(0)); setTimeout(() => process.exit(0), 1500).unref(); });
    }
  }

  private async beat() {
    if (!this.id) return;
    try { await this.repo.update(this.id, { lastBeatAt: new Date(), rssMb: Math.round(process.memoryUsage().rss / 1048576), requests: counters.requests }); } catch { /* best effort */ }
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
      rssMb: r.rssMb, requests: r.requests, endedBy: r.endedBy ?? 'no stop signal (killed or still running)', node: r.node,
    }));
  }
}

@Module({ imports: [TypeOrmModule.forFeature([EngineBoot])], providers: [DiagService], exports: [DiagService] })
export class DiagModule {}
