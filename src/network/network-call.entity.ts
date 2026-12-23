import { Column, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

// The network call limit: one row per (site, call type, subject, day). `done` = the call reached the plugin (it answered); `tries` = calls that
// failed at hosting level (503, timeout, ...). See call-limit.ts.
@Entity('network_calls')
@Index('network_call_key', ['site', 'type', 'subject', 'day'], { unique: true })
export class NetworkCall {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'varchar', length: 255 }) site: string;
  @Column({ type: 'varchar', length: 40 }) type: string;
  @Column({ type: 'varchar', length: 120 }) subject: string;
  @Column({ type: 'varchar', length: 10 }) day: string; // YYYY-MM-DD in the business timezone (India)
  @Column({ type: 'int', default: 0 }) done: number;
  @Column({ type: 'int', default: 0 }) tries: number;
  @Column({ type: 'int', default: 0 }) http: number;
  @UpdateDateColumn() updatedAt: Date;
}
