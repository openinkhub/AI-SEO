import { Column, Entity, PrimaryColumn } from 'typeorm';

// Email Marketing: the one permanent, shareable "live" link of the report (id is always 'live'). The token is the secret part of the link;
// creating a new one switches the old link off.
@Entity('email_share')
export class EmailShare {
  @PrimaryColumn({ type: 'varchar', length: 20 }) id: string;
  @Column({ type: 'varchar', length: 80 }) token: string;
  @Column({ type: 'datetime' }) createdAt: Date;
}
