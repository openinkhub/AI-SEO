import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from 'typeorm';

// Backlinks 1000 (Layers 35-59): one row per blog of the month (990 tier blogs + 10 master blogs). The plan columns come from the rules in backlinks1000.ts;
// the keyword / anchor / target columns are filled from the customer's registration (Tier 1, master) and from the Topical Authority sheet (Tier 2-4).
@Entity('bl1000_slots')
@Unique('bl1000_slot', ['projectId', 'blogNo'])
@Index('bl1000_customer', ['customerId', 'monthIndex', 'layerNo'])
export class Bl1000Slot {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column() customerId: string;
  @Column() projectId: string;
  @Column({ type: 'int' }) monthIndex: number;
  @Column({ type: 'int' }) blogNo: number;
  @Column({ type: 'int' }) layerNo: number;
  @Column({ type: 'int' }) day: number;
  @Column({ type: 'varchar', length: 10 }) kind: string; // tier | master
  @Column({ type: 'int' }) tier: number; // 1-4, 0 = master
  @Column({ type: 'int' }) line: number; // 1-6: keyword + page pair
  @Column({ type: 'int', nullable: true }) siteNo: number | null;
  @Column({ type: 'varchar', length: 255, nullable: true }) site: string | null;
  @Column({ type: 'int' }) wordTarget: number;
  @Column({ type: 'varchar', length: 20 }) keywordRole: string; // seed | primary | sub_primary | secondary
  @Column({ type: 'varchar', length: 300, nullable: true }) keyword: string | null;
  @Column({ type: 'varchar', length: 300, nullable: true }) anchorText: string | null;
  @Column({ type: 'varchar', length: 20 }) targetKind: string; // customer_page | upper_tier
  @Column({ type: 'text', nullable: true }) targetUrl: string | null; // Tier 1 / master: the customer's page; Tier 2-4: the published URL of the parent blog (filled at publishing)
  @Column({ type: 'int', nullable: true }) parentNo: number | null;
  @Column({ type: 'varchar', length: 12 }) outbound: string; // authority | website
  @Column({ type: 'varchar', length: 20, default: 'planned' }) status: string; // planned | written | published
  @Column({ type: 'text', nullable: true }) publishedUrl: string | null;
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}
