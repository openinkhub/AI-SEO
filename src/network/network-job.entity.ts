import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

// A network run over all sites that the Engine must finish even if the hosting restarts it part-way: the row stays "running" until
// every site has answered, and the Engine continues it (only the sites that have not answered since it began) when it starts again.
@Entity('network_jobs')
export class NetworkJob {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  customerId: string;

  @Column({ type: 'varchar', length: 20 })
  kind: string;

  // 'all' (a fresh run over every site: resumes with `since`) or 'missing' (only sites without any result: resumes the same way).
  @Column({ type: 'varchar', length: 10 })
  scope: string;

  // JSON of the NetworkOptions used for the run (consent ticks, account type...). No secrets.
  @Column({ type: 'text' })
  options: string;

  // ISO time the run began (server clock).
  @Column({ type: 'varchar', length: 30 })
  since: string;

  // running | done | failed | expired | superseded
  @Column({ type: 'varchar', length: 12, default: 'running' })
  status: string;

  @Column({ type: 'int', default: 0 })
  resumes: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
