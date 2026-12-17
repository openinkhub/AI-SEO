import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

// The network-wide email / SMS / WhatsApp values the admin keeps in the Engine and pushes to the Openink network sites
// (plugin 4.18.14+, POST /openink/v1/settings). One row (id 'main'); the values are AES-256-GCM encrypted
// (API_KEYS_SECRET) and are never returned to the browser, only "saved / last 4 characters".
@Entity('network_settings')
export class NetworkSettings {
  @PrimaryColumn({ type: 'varchar', length: 20 })
  id: string;

  @Column({ type: 'text', nullable: true })
  valuesEnc: string | null;

  @UpdateDateColumn()
  updatedAt: Date;
}
