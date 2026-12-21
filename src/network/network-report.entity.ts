import { Column, Entity, Index, PrimaryColumn, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

// SEO audit reports from the network sites (plugin 4.18.21+). Every site audits what it publishes (admin articles, Verified
// Author articles, business profile pages); the Engine collects the result. One row per (site, type, item).
@Entity('network_reports')
@Index(['site', 'type', 'itemId'], { unique: true })
@Index(['ref'])
@Index(['email'])
export class NetworkReport {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 255 })
  site: string;

  @Column({ type: 'varchar', length: 20 })
  type: string; // article | business_profile

  @Column({ type: 'int' })
  itemId: number;

  @Column({ type: 'varchar', length: 30, default: '' })
  kind: string; // admin_article | author_article | business_profile

  @Column({ type: 'varchar', length: 30, default: '' })
  source: string;

  @Column({ type: 'varchar', length: 100, default: '' })
  ref: string; // the Engine's article ref (sent with the article call)

  @Column({ type: 'varchar', length: 500, default: '' })
  url: string;

  @Column({ type: 'varchar', length: 300, default: '' })
  title: string;

  @Column({ type: 'varchar', length: 255, default: '' })
  email: string;

  @Column({ type: 'int', default: 0 })
  score: number;

  @Column({ type: 'varchar', length: 30, default: '' })
  band: string;

  @Column({ type: 'int', default: 0 })
  failed: number;

  @Column({ type: 'int', default: 0 })
  brokenLinks: number;

  @Column({ type: 'varchar', length: 60, default: '' })
  businessLink: string;

  @Column({ type: 'varchar', length: 60, default: '' })
  indexnow: string;

  @Column({ type: 'tinyint', nullable: true })
  sitemap: number | null;

  @Column({ type: 'bigint', default: 0 })
  checkedAt: string; // unix seconds as the site reports it

  @UpdateDateColumn()
  fetchedAt: Date;

  // The full report as the site sent it (failed checks with reasons, every link, live page status, PageSpeed).
  @Column({ type: 'mediumtext' })
  report: string;
}

// A "report ready" notice from a site. Not trusted and carries no content: it only says "fetch item X from site Y".
@Entity('network_report_notices')
@Index(['site', 'type', 'itemId'], { unique: true })
export class NetworkReportNotice {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 255 })
  site: string;

  @Column({ type: 'varchar', length: 20 })
  type: string;

  @Column({ type: 'int' })
  itemId: number;

  @Column({ type: 'bigint', default: 0 })
  checkedAt: string;

  @UpdateDateColumn()
  receivedAt: Date;
}

// Where the sweep of each site stopped ("everything checked since ...").
@Entity('network_report_sync')
export class NetworkReportSync {
  @PrimaryColumn({ type: 'varchar', length: 255 })
  site: string;

  @Column({ type: 'bigint', default: 0 })
  since: string;

  @Column({ type: 'bigint', default: 0 })
  lastOk: string;

  @Column({ type: 'varchar', length: 400, default: '' })
  lastError: string;
}
