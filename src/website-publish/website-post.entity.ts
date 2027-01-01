import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export type WebsiteKind = 'article' | 'guest-post' | 'business-profile';

// One article, guest post or business profile for openinkhub.io. `fields` is what the form holds; `image` is a WebP picture (base64).
@Entity('website_posts')
export class WebsitePost {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'varchar', length: 20 }) kind: WebsiteKind;
  @Index({ unique: true }) @Column({ type: 'varchar', length: 80 }) slug: string;
  @Column({ type: 'varchar', length: 120, default: '' }) title: string;
  @Column({ type: 'longtext' }) fields: string;
  @Column({ type: 'longtext', nullable: true }) image: string | null;
  // draft: never sent or taken down; sent: on GitHub, the website is building; live: seen on the website
  @Column({ type: 'varchar', length: 10, default: 'draft' }) status: 'draft' | 'sent' | 'live';
  // IST times as the website writes them (2027-01-01T10:00:00)
  @Column({ type: 'varchar', length: 19, default: '' }) firstSent: string;
  @Column({ type: 'varchar', length: 19, default: '' }) lastSent: string;
  @Column({ type: 'boolean', default: false }) changed: boolean; // edited after the last send
  @Column({ type: 'varchar', length: 40, default: '' }) commit: string;
  @Column({ type: 'varchar', length: 36, default: '' }) updatedBy: string;
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}
