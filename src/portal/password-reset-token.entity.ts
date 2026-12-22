import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

// A "forgot password" link. Only the SHA-256 of the token is stored (the token itself exists only in the email); one use, one hour.
@Entity('customer_password_resets')
export class PasswordResetToken {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @Column({ type: 'varchar', length: 36 }) customerId: string;
  @Index({ unique: true }) @Column({ type: 'varchar', length: 64 }) tokenHash: string;
  @Column({ type: 'datetime' }) expiresAt: Date;
  @CreateDateColumn() createdAt: Date;
}
