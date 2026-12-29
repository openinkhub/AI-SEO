import { Column, Entity, PrimaryColumn } from 'typeorm';

// Email Marketing: the latest Google SERP snapshot (SerpApi site: search) of a link, kept so the PDF report can show it later.
@Entity('email_serp_snapshots')
export class EmailSnapshot {
  @PrimaryColumn({ type: 'varchar', length: 40 }) urlKey: string;
  @Column({ type: 'varchar', length: 700 }) url: string;
  @Column({ type: 'datetime' }) capturedAt: Date;
  // JSON text: { query, found, position, title, link, displayedLink, snippet, totalResults, googleUrl, results[], error? }
  @Column({ type: 'longtext' }) data: string;
}
