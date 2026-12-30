import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

// Email Marketing contact directory: one row per email address, in one of three categories (Investor, Incubator, Startup). Filled and updated by Excel upload.
@Entity('email_contact')
export class EmailContact {
  @PrimaryGeneratedColumn() id: number;
  @Index({ unique: true }) @Column({ type: 'varchar', length: 190 }) email: string;
  @Index() @Column({ type: 'varchar', length: 20 }) category: string;
  @Column({ type: 'varchar', length: 400, nullable: true }) name: string | null;
  @Column({ type: 'varchar', length: 60, nullable: true }) phone: string | null;
  // 'personal' (Gmail, Yahoo, Outlook ...) or 'company' (own domain), worked out from the address.
  @Column({ type: 'varchar', length: 10, default: 'company' }) mailbox: string;
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}
