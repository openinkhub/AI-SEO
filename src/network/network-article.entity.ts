import { Column, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

// One article the admin sent through the network (key-free signed publishing, plugin 4.18.12+). The article text is kept
// once per (customer, ref) so a failed site can be retried or the article edited; `ref` is the id the sites use to
// update instead of duplicating.
@Entity('network_article_docs')
@Index(['customerId', 'ref'], { unique: true })
export class NetworkArticleDoc {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  customerId: string;

  @Column({ type: 'varchar', length: 100 })
  ref: string;

  @Column({ type: 'varchar', length: 300 })
  title: string;

  // The article fields as JSON (no email: the login email is read from the customer when sending).
  @Column({ type: 'mediumtext' })
  payload: string;

  // The sites it was sent to, one per line.
  @Column({ type: 'text' })
  sites: string;

  @UpdateDateColumn()
  updatedAt: Date;
}

// The latest answer of each site for one article ref.
@Entity('network_articles')
@Index(['customerId', 'ref', 'site'], { unique: true })
export class NetworkArticle {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  customerId: string;

  @Column({ type: 'varchar', length: 100 })
  ref: string;

  @Column({ type: 'varchar', length: 255 })
  site: string;

  @Column({ type: 'varchar', length: 12, default: 'publish' })
  action: string; // publish | unpublish | delete (the last request sent)

  @Column({ type: 'varchar', length: 12 })
  status: string; // created | updated | unpublished | deleted | error

  @Column({ type: 'int', default: 0 })
  http: number;

  @Column({ type: 'varchar', length: 600, default: '' })
  message: string;

  @Column({ type: 'varchar', length: 40, nullable: true })
  postId: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  url: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  postStatus: string | null; // publish | draft | trash ...

  @Column({ type: 'varchar', length: 40, nullable: true })
  quotaStatus: string | null; // e.g. daily_limit_reached

  @UpdateDateColumn()
  updatedAt: Date;
}
