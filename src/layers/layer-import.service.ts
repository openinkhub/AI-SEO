import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Project } from '../projects/project.entity';
import { LayersService } from './layers.service';
import { ProjectLayer } from './project-layer.entity';
import { Layer4Keyword, Layer4Platform } from './layer4.entities';
import { Layer5Platform, Layer5Prompt } from './layer5.entities';
import { Layer6Keyword, Layer6Platform } from './layer6.entities';
import { Layer7Question, Layer7State } from './layer7.entities';
import { Layer8Item, Layer8Platform } from './layer8.entities';
import { Layer9Faq, Layer9Platform } from './layer9.entities';
import { Layer10Platform, Layer10Quora } from './layer10.entities';
import { ConsolidatedRecord } from './consolidation.entities';
import { Layer11Keyword, Layer11State } from './layer11.entities';
import { Layer11Master, Layer12Row, Layer12State, Layer13Row, Layer14Row } from './layer12.entities';

// What each of Layers 4-14 stores for one month (every table keyed by projectId = one customer month).
const TABLES: Record<number, Function[]> = {
  4: [Layer4Keyword, Layer4Platform],
  5: [Layer5Prompt, Layer5Platform],
  6: [Layer6Keyword, Layer6Platform],
  7: [Layer7Question, Layer7State],
  8: [Layer8Item, Layer8Platform],
  9: [Layer9Faq, Layer9Platform],
  10: [Layer10Quora, Layer10Platform],
  11: [Layer11Keyword, Layer11State, ConsolidatedRecord, Layer11Master],
  12: [Layer12Row, Layer12State],
  13: [Layer13Row],
  14: [Layer14Row],
};

export const IMPORTABLE_LAYERS = Object.keys(TABLES).map(Number);

// Admin tool: copy one Layer (4-14) of an earlier month into another month of the same customer.
@Injectable()
export class LayerImportService {
  constructor(
    private readonly ds: DataSource,
    private readonly layers: LayersService,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    @InjectRepository(ProjectLayer) private readonly rows: Repository<ProjectLayer>,
  ) {}

  private idx(m: string, what: string): number {
    const n = parseInt(String(m ?? '').replace(/^m/i, ''), 10);
    if (isNaN(n) || n < 0) throw new BadRequestException(`${what} is required, e.g. M0.`);
    return n;
  }

  // Number of rows the Layer holds in a month (used by the page to tell which earlier months have data).
  async counts(customerId: string, layerNo: number) {
    this.check(layerNo);
    const projects = await this.projects.find({ where: { customerId }, order: { monthIndex: 'ASC' } });
    const main = this.ds.getRepository(TABLES[layerNo][0] as any);
    const out: Array<{ month: string; monthIndex: number; rows: number }> = [];
    for (const p of projects) out.push({ month: p.monthCode, monthIndex: p.monthIndex, rows: await main.count({ where: { projectId: p.id } as any }) });
    return { layer: layerNo, months: out };
  }

  private check(layerNo: number) {
    if (!TABLES[layerNo]) throw new BadRequestException('Only Layers 4 to 14 can be imported from an earlier month.');
  }

  async importFromMonth(customerId: string, layerNo: number, fromMonth: string, toMonth: string) {
    this.check(layerNo);
    const fromIdx = this.idx(fromMonth, 'fromMonth');
    const toIdx = this.idx(toMonth, 'toMonth');
    if (fromIdx >= toIdx) throw new BadRequestException('Import from an earlier month: the source month must come before this month.');
    const [src, dst] = await Promise.all([
      this.projects.findOne({ where: { customerId, monthIndex: fromIdx } }),
      this.projects.findOne({ where: { customerId, monthIndex: toIdx } }),
    ]);
    if (!src) throw new NotFoundException(`Month M${fromIdx} does not exist for this customer.`);
    if (!dst) throw new NotFoundException(`Month M${toIdx} does not exist for this customer.`);
    const main = this.ds.getRepository(TABLES[layerNo][0] as any);
    if (!(await main.count({ where: { projectId: src.id } as any }))) throw new BadRequestException(`Layer ${layerNo} of ${src.monthCode} has no data to import.`);

    let copied = 0;
    await this.ds.transaction(async (em) => {
      for (const entity of TABLES[layerNo]) {
        const repo = em.getRepository(entity as any);
        const meta = repo.metadata;
        const skip = new Set(meta.columns.filter((c) => c.isPrimary || c.isCreateDate || c.isUpdateDate).map((c) => c.propertyName));
        const found: any[] = await repo.find({ where: { projectId: src.id } as any });
        await repo.delete({ projectId: dst.id } as any);
        const clones = found.map((r) => {
          const c: any = {};
          for (const col of meta.columns) {
            if (skip.has(col.propertyName)) continue;
            c[col.propertyName] = r[col.propertyName];
          }
          c.projectId = dst.id;
          c.customerId = customerId;
          if ('monthIndex' in c) c.monthIndex = dst.monthIndex;
          // A run that was in flight in the source month is not a run in this month.
          if (c.status === 'running') c.status = 'idle';
          return c;
        });
        for (let i = 0; i < clones.length; i += 200) await repo.save(repo.create(clones.slice(i, i + 200)));
        if (entity === TABLES[layerNo][0]) copied = clones.length;
      }
    });

    // The Layer's row in the schedule follows the source month (done stays done; started stays started).
    const srcRow = await this.rows.findOne({ where: { customerId, monthIndex: fromIdx, layerNo } });
    if (srcRow?.status === 'done') await this.layers.setByMonth(customerId, toIdx, layerNo, 'done');
    else await this.layers.markInProgress(customerId, toIdx, layerNo);
    return { ok: true, layer: layerNo, from: src.monthCode, to: dst.monthCode, rows: copied };
  }
}
