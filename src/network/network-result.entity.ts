import { Column, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

// Latest answer of each network site for one customer and one call (account | author | profile | keys), or the
// global health check (customerId '_global', kind 'ping'). One row per (customer, call, site); a re-run updates it.
@Entity('network_results')
@Index(['customerId', 'kind', 'site'], { unique: true })
export class NetworkResult {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  customerId: string;

  @Column({ type: 'varchar', length: 20 })
  kind: string;

  @Column({ type: 'varchar', length: 255 })
  site: string;

  @Column({ type: 'varchar', length: 12 })
  status: string; // created | exists | ok | removed | kept | error

  @Column({ type: 'int', default: 0 })
  http: number;

  @Column({ type: 'varchar', length: 600, default: '' })
  message: string;

  // Public link the site made (author page or business profile).
  @Column({ type: 'varchar', length: 500, nullable: true })
  url: string | null;

  @Column({ type: 'varchar', length: 12, nullable: true })
  mode: string | null; // business profile: verified | api_granted

  @Column({ type: 'boolean', nullable: true })
  verified: boolean | null;

  // The site's answer without secrets (ping: plugin version, SMS/SMTP state).
  @Column({ type: 'text', nullable: true })
  detail: string | null;

  // Publishing API key, AES-256-GCM encrypted (API_KEYS_SECRET). Never listed, only decrypted for download / posting.
  @Column({ type: 'text', nullable: true })
  keyEnc: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  publishEndpoint: string | null;

  @UpdateDateColumn()
  updatedAt: Date;
}
