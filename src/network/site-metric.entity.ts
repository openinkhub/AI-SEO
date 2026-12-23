import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

// DA / PA / SS (and TB / QB) of one site, updated once a month from the Admin's bulk sheet (see site-metrics.ts). `host` is a main domain or, when the
// sheet lists it, a sub-site of its own. `month` = the month the numbers belong to (YYYY-MM).
@Entity('site_metrics')
export class SiteMetricRow {
  @PrimaryColumn({ type: 'varchar', length: 190 }) host: string;
  @Column({ type: 'int', nullable: true }) da: number | null;
  @Column({ type: 'int', nullable: true }) pa: number | null;
  @Column({ type: 'int', nullable: true }) ss: number | null;
  @Column({ type: 'varchar', length: 20, nullable: true }) tb: string | null;
  @Column({ type: 'varchar', length: 20, nullable: true }) qb: string | null;
  @Column({ type: 'varchar', length: 7 }) month: string;
  @Column({ type: 'varchar', length: 12, default: 'sheet' }) source: string; // seed | sheet
  @UpdateDateColumn() updatedAt: Date;
}
