import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, MoreThanOrEqual, Not, Repository } from 'typeorm';
import { Project } from '../projects/project.entity';
import { ProjectLayer } from './project-layer.entity';

// Admin only: permanently clears the data of Layers 4 and above for one customer from a month onwards (never M0). Every table that
// stores a layer's rows by projectId is emptied for those months,
// and the Layer schedule rows go back to "pending" (rows marked "not applicable" stay as they are).
@Injectable()
export class LayerClearService {
  constructor(
    private readonly ds: DataSource,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    @InjectRepository(ProjectLayer) private readonly pl: Repository<ProjectLayer>,
  ) {}

  // `keep` = table names to leave alone (e.g. audit_runs).
  private tables(keep: string[] = []) {
    return this.ds.entityMetadatas.filter((m) => m.target !== Project && m.target !== ProjectLayer && !keep.includes(m.tableName) && m.columns.some((c) => c.propertyName === 'projectId'));
  }

  private async months(customerId: string, fromMonth: number): Promise<Project[]> {
    if (!Number.isInteger(fromMonth) || fromMonth < 1 || fromMonth > 12) throw new BadRequestException('fromMonth must be between 1 and 12 (M0 is never cleared).');
    const all = await this.projects.find({ where: { customerId } });
    if (!all.length) throw new NotFoundException('Customer has no months.');
    return all.filter((p) => p.monthIndex >= fromMonth).sort((a, b) => a.monthIndex - b.monthIndex);
  }

  // Dry run: how many rows each table holds for those months.
  async plan(customerId: string, fromMonth: number, keep: string[] = []) {
    const ms = await this.months(customerId, fromMonth);
    const ids = ms.map((p) => p.id);
    const tables: Array<{ table: string; rows: number }> = [];
    if (ids.length) {
      for (const m of this.tables(keep)) {
        const col = m.findColumnWithPropertyName('projectId')!.databaseName;
        const n = await this.ds.createQueryBuilder().select('COUNT(*)', 'n').from(m.target, 't').where(`t.${col} IN (:...ids)`, { ids }).getRawOne();
        const rows = Number(n?.n || 0);
        if (rows) tables.push({ table: m.tableName, rows });
      }
    }
    const layers = ids.length ? await this.pl.count({ where: { customerId, projectId: In(ids), layerNo: MoreThanOrEqual(4), status: Not(In(['pending', 'not_applicable'])) } }) : 0;
    return { fromMonth, months: ms.map((p) => p.monthCode), tables, layerRowsToReset: layers, totalRows: tables.reduce((s, t) => s + t.rows, 0) };
  }

  async clear(customerId: string, fromMonth: number, confirm: string, keep: string[] = []) {
    if (confirm !== 'DELETE') throw new BadRequestException('Send {"confirm":"DELETE"} to confirm the permanent deletion.');
    const ms = await this.months(customerId, fromMonth);
    const ids = ms.map((p) => p.id);
    const before = await this.plan(customerId, fromMonth, keep);
    if (!ids.length) return { ...before, deleted: 0 };
    await this.ds.transaction(async (em) => {
      for (const m of this.tables(keep)) {
        const col = m.findColumnWithPropertyName('projectId')!.databaseName;
        await em.createQueryBuilder().delete().from(m.target).where(`${col} IN (:...ids)`, { ids }).execute();
      }
      await em.getRepository(ProjectLayer).update({ customerId, projectId: In(ids), layerNo: MoreThanOrEqual(4), status: Not('not_applicable') }, { status: 'pending', completedAt: null });
    });
    return { ...before, deleted: before.totalRows };
  }
}
