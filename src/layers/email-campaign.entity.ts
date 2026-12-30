import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

// Email Marketing campaigns: one campaign sends the template to a category of the contact directory under a sending rule (per-mailbox daily cap, daily
// window, days), and every mail is tracked (opens, clicks, unsubscribe, bounce).
@Entity('email_campaign')
export class EmailCampaign {
  @PrimaryGeneratedColumn() id: number;
  @Column({ type: 'varchar', length: 120 }) name: string;
  @Column({ type: 'varchar', length: 20 }) category: string; // Startup
  @Column({ type: 'varchar', length: 10, default: 'company' }) audience: string; // 'company' = company e-mail addresses only, 'all' = every address of the category
  @Column({ type: 'varchar', length: 12, default: 'draft' }) status: string; // draft | running | paused | done
  @Column({ type: 'int', default: 100 }) perMailboxPerDay: number;
  @Column({ type: 'varchar', length: 5, default: '09:00' }) windowStart: string; // India time
  @Column({ type: 'varchar', length: 5, default: '17:00' }) windowEnd: string;
  @Column({ type: 'varchar', length: 20, default: '1,2,3,4,5,6' }) days: string; // 0 = Sunday
  // JSON { subject, preheader, html, text, links[] }: the template frozen when the campaign starts (links are numbered so a click goes through the Engine).
  @Column({ type: 'longtext', nullable: true }) snapshot: string | null;
  @Column({ type: 'varchar', length: 300, nullable: true }) lastError: string | null;
  @Column({ type: 'datetime', nullable: true }) startedAt: Date | null;
  @Column({ type: 'datetime', nullable: true }) finishedAt: Date | null;
  @CreateDateColumn() createdAt: Date;
}

// One row per recipient of a campaign.
@Entity('email_send')
@Index(['campaignId', 'contactId'], { unique: true })
@Index(['campaignId', 'status'])
export class EmailSend {
  @PrimaryGeneratedColumn() id: number;
  @Column({ type: 'int' }) campaignId: number;
  @Column({ type: 'int' }) contactId: number;
  @Column({ type: 'varchar', length: 190 }) email: string;
  @Column({ type: 'varchar', length: 12, default: 'queued' }) status: string; // queued | sent | bounced | failed | skipped
  @Column({ type: 'varchar', length: 120, nullable: true }) sender: string | null;
  @Index({ unique: true }) @Column({ type: 'varchar', length: 40 }) token: string;
  @Column({ type: 'int', default: 0 }) attempts: number;
  @Column({ type: 'datetime', nullable: true }) notBefore: Date | null;
  @Index() @Column({ type: 'datetime', nullable: true }) sentAt: Date | null;
  @Column({ type: 'varchar', length: 300, nullable: true }) error: string | null;
  @Column({ type: 'int', default: 0 }) opens: number;
  @Column({ type: 'datetime', nullable: true }) openedAt: Date | null;
  @Column({ type: 'int', default: 0 }) clicks: number;
  @Column({ type: 'datetime', nullable: true }) clickedAt: Date | null;
  @Column({ type: 'datetime', nullable: true }) unsubscribedAt: Date | null;
}

// Every open / click / unsubscribe, kept for the per-link breakdown.
@Entity('email_event')
export class EmailEvent {
  @PrimaryGeneratedColumn() id: number;
  @Index() @Column({ type: 'int' }) sendId: number;
  @Index() @Column({ type: 'int' }) campaignId: number;
  @Column({ type: 'varchar', length: 10 }) type: string; // open | click | unsub
  @Column({ type: 'varchar', length: 700, nullable: true }) url: string | null;
  @Column({ type: 'varchar', length: 200, nullable: true }) ua: string | null;
  @CreateDateColumn() createdAt: Date;
}
