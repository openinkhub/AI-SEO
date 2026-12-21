import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from 'typeorm';

// Layers 31 / 32 - Guest Post 10 / 20: one post per predefined blog site per month, published through the network article API as the
// customer's Verified Author. Content is written/pasted by the Admin; SEO metrics are computed here before and after publishing.
@Entity('layer31_posts')
@Unique('layer31_slot_v2', ['projectId', 'layerNo', 'site'])
@Index('layer31_customer', ['customerId', 'monthIndex'])
export class Layer31Post {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column() customerId: string;
  @Column() projectId: string;
  @Column({ type: 'int' }) monthIndex: number;
  // 31 = Guest Post 10, 32 = Guest Post 20
  @Column({ type: 'int', default: 31 }) layerNo: number;
  @Column({ type: 'varchar', length: 255 }) site: string;
  @Column({ type: 'varchar', length: 100 }) ref: string;
  @Column({ type: 'varchar', length: 300, nullable: true }) title: string | null;
  @Column({ type: 'varchar', length: 200, nullable: true }) seoTitle: string | null;
  @Column({ type: 'varchar', length: 400, nullable: true }) metaDescription: string | null;
  @Column({ type: 'varchar', length: 120, nullable: true }) keyword: string | null;
  @Column({ type: 'varchar', length: 120, nullable: true }) category: string | null;
  @Column({ type: 'varchar', length: 500, nullable: true }) imageUrl: string | null;
  @Column({ type: 'longtext', nullable: true }) content: string | null;
  @Column({ type: 'int', default: 0 }) seoScore: number;
  @Column({ type: 'json', nullable: true }) metrics: unknown | null;
  // draft | published | error
  @Column({ type: 'varchar', length: 12, default: 'draft' }) status: string;
  @Column({ type: 'varchar', length: 700, nullable: true }) url: string | null;
  @Column({ type: 'datetime', nullable: true }) publishedAt: Date | null;
  @Column({ type: 'varchar', length: 600, nullable: true }) message: string | null;
  @Column({ type: 'int', default: 0 }) attempts: number;
  @Column({ type: 'json', nullable: true }) live: unknown | null;
  // Planning fields from the uploaded Guest Post sheet (secondary keyword, anchor, outbound/source links, FAQ ...).
  @Column({ type: 'json', nullable: true }) sheet: Record<string, unknown> | null;
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}
