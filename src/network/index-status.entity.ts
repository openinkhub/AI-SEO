import { Column, CreateDateColumn, Entity, Index, PrimaryColumn, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

// One row per link (article, author page, business profile, layer link) with the latest Google and Bing answer.
// Keyed by the normalized URL, so every report that shows a link finds its status the same way.
@Entity('index_status')
@Index(['urlKey'], { unique: true })
@Index(['site'])
export class IndexStatus {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 40 })
  urlKey: string; // sha1 of the normalized URL

  @Column({ type: 'varchar', length: 500 })
  url: string;

  @Column({ type: 'varchar', length: 255, default: '' })
  site: string; // the page's origin, e.g. https://app.crazyshots.blog

  // ---- Google (URL Inspection API) ----
  @Column({ type: 'varchar', length: 255, default: '' })
  googleProperty: string;

  @Column({ type: 'boolean', nullable: true })
  googleIndexed: boolean | null; // verdict PASS = true; NEUTRAL / FAIL = false; null = not known

  @Column({ type: 'varchar', length: 30, default: '' })
  googleVerdict: string;

  @Column({ type: 'varchar', length: 200, default: '' })
  googleCoverage: string; // e.g. "Submitted and indexed", "Crawled - currently not indexed"

  @Column({ type: 'varchar', length: 60, default: '' })
  googleIndexingState: string;

  @Column({ type: 'varchar', length: 40, default: '' })
  googleRobots: string;

  @Column({ type: 'varchar', length: 40, default: '' })
  googleFetch: string;

  @Column({ type: 'datetime', nullable: true })
  googleLastCrawl: Date | null;

  @Column({ type: 'boolean', nullable: true })
  googleCanonicalOk: boolean | null; // googleCanonical equals userCanonical; false = Google chose another URL

  @Column({ type: 'varchar', length: 600, default: '' })
  googleLink: string; // the same result in Search Console

  @Column({ type: 'varchar', length: 300, default: '' })
  googleError: string; // 'no_property' = the site is not in the Search Console account; otherwise the last error

  // ---- Bing (GetUrlInfo: crawl data only, never "indexed") ----
  @Column({ type: 'boolean', nullable: true })
  bingCrawled: boolean | null;

  @Column({ type: 'datetime', nullable: true })
  bingLastCrawl: Date | null;

  @Column({ type: 'datetime', nullable: true })
  bingDiscovery: Date | null;

  @Column({ type: 'int', nullable: true })
  bingHttp: number | null;

  @Column({ type: 'int', nullable: true })
  bingSize: number | null;

  @Column({ type: 'varchar', length: 300, default: '' })
  bingError: string;

  // When the engine last got an answer (null = never checked).
  @Column({ type: 'datetime', nullable: true })
  checkedAt: Date | null;

  @CreateDateColumn()
  firstSeenAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}

// State of the daily job (one row, id 'main'), shown on the dashboard.
@Entity('index_status_run')
export class IndexStatusRun {
  @PrimaryColumn({ type: 'varchar', length: 20 })
  id: string;

  // idle | running | done | google_signin_needed | not_configured | error
  @Column({ type: 'varchar', length: 30, default: 'idle' })
  state: string;

  @Column({ type: 'datetime', nullable: true })
  startedAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  finishedAt: Date | null;

  @Column({ type: 'int', default: 0 })
  due: number;

  @Column({ type: 'int', default: 0 })
  checked: number;

  @Column({ type: 'int', default: 0 })
  quotaStopped: number; // properties stopped for the day by a 429

  @Column({ type: 'varchar', length: 400, default: '' })
  message: string;
}

// The last finished Search Console sitemap job (status or submit), kept so it survives an Engine restart.
@Entity('sitemap_state')
export class SitemapState {
  @PrimaryColumn({ type: 'varchar', length: 20 }) id: string;
  @Column({ type: 'longtext' }) data: string;
  @Column({ type: 'datetime' }) savedAt: Date;
}
