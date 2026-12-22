import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

// A customer's own sign-in for the new customer panel. One per customer. Imported from the WordPress wp_users table
// (login, email, password hash); the first successful sign-in upgrades the WP hash to a plain bcrypt hash.
@Entity('customer_accounts')
export class CustomerAccount {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index({ unique: true }) @Column({ type: 'varchar', length: 36 }) customerId: string;
  @Column({ type: 'varchar', length: 40, nullable: true }) wpUserId: string | null;
  @Index() @Column({ type: 'varchar', length: 60 }) login: string;
  @Index() @Column({ type: 'varchar', length: 100 }) email: string;
  @Column({ type: 'varchar', length: 255 }) passwordHash: string;
  @Column({ type: 'varchar', length: 10, default: 'wp' }) hashKind: string;
  @Column({ type: 'datetime', nullable: true }) lastLoginAt: Date | null;
  // Set (whole seconds) when the password is changed or reset: tokens issued before it stop working.
  @Column({ type: 'datetime', nullable: true }) passwordChangedAt: Date | null;
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}
