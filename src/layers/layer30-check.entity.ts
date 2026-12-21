import { Column, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

// Layer 30 checklist report: one row per (customer, network site) holding the result of the live-page checks on the Business Profile link.
@Entity('layer30_checks')
@Index(['customerId', 'site'], { unique: true })
export class Layer30Check {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'varchar', length: 36 }) customerId: string;
  @Column({ type: 'varchar', length: 255 }) site: string;
  @Column({ type: 'varchar', length: 600, nullable: true }) url: string | null;
  @Column({ type: 'int', default: 0 }) httpStatus: number;
  @Column({ type: 'int', default: 0 }) passed: number;
  @Column({ type: 'int', default: 0 }) total: number;
  // JSON: [{ group, id, label, ok: true | false | null, detail }]
  @Column({ type: 'longtext', nullable: true }) report: string | null;
  // Google index confirmed by a search (SerpApi): null = not asked
  @Column({ type: 'boolean', nullable: true }) googleIndexed: boolean | null;
  @Column({ type: 'datetime', nullable: true }) googleCheckedAt: Date | null;
  @Column({ type: 'varchar', length: 300, nullable: true }) message: string | null;
  @UpdateDateColumn() updatedAt: Date;
}
