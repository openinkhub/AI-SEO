import { Column, Entity, PrimaryColumn } from 'typeorm';

// One row ('gate'): when the billing rule went live. Customers created before it, and the months that had already started by then,
// keep running; every month that opens afterwards (and every month of a new account) waits for a Paid / Partially paid bill.
@Entity('billing_gate')
export class BillingGate {
  @PrimaryColumn({ type: 'varchar', length: 16 })
  id: string;

  @Column({ type: 'varchar', length: 10 })
  startedOn: string; // YYYY-MM-DD in the business time zone

  @Column({ type: 'datetime' })
  startedAt: Date;
}
