import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

// Engine equivalent of the WP plugin's Layer 1-3 "Onboarding & Profile
// Ownership" — the Company Profile card on the ACT portal's Profile page.
// One row per agency client ("Customer" here = the WP plugin's per-user
// profile owner).
export enum CustomerStatus {
  ONBOARDING = 'onboarding',
  ACTIVE = 'active',
  PAUSED = 'paused',
}

@Entity('customers')
export class Customer {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // WP user ID this customer was synced from (WP↔Engine integration,
  // decisions 1/2/4). Null for a customer created directly in the
  // Engine (e.g. manually by Admin) rather than via WP signup sync.
  @Column({ nullable: true, unique: true })
  wpUserId: string | null;

  // 'wp_sync' = created/kept in sync from the WP signup/profile flow;
  // 'manual' = created directly in the Engine admin dashboard.
  @Column({ default: 'manual' })
  source: string;

  @Column()
  companyName: string;

  @Column({ nullable: true })
  website: string | null;

  @Column({ nullable: true })
  industry: string | null;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ nullable: true })
  contactName: string | null;

  @Column({ nullable: true })
  contactEmail: string | null;

  // ---- Layer 1 "ACT Account Registration" (mirrors the WP account) ----
  // WP user_email: the account / login email ("Registered Email").
  @Column({ nullable: true })
  accountEmail: string | null;

  // WP display/login name ("User Name - Login Identity").
  @Column({ nullable: true })
  userName: string | null;

  // WP user_registered, kept as the raw 'YYYY-MM-DD HH:mm:ss' string WP
  // stores (the Month Cycle rule uses only its date part, no timezone shift).
  @Column({ type: 'varchar', length: 19, nullable: true })
  registeredAt: string | null;

  // Admin-only "ACT authoritative date" override; null = use registeredAt.
  @Column({ type: 'varchar', length: 19, nullable: true })
  actDate: string | null;

  // Page Image Library: how many pages the first live fetch found (WP's
  // "Originally Fetched"). Re-baselined when a fetch runs on an empty library.
  @Column({ type: 'int', nullable: true })
  pagesFetchedCount: number | null;

  // Where this customer logs in to the WP customer portal (sent by WP at
  // signup); used in the welcome / resend emails.
  @Column({ type: 'varchar', length: 255, nullable: true })
  portalLoginUrl: string | null;

  // Where notifications go. Null = fall back to accountEmail (WP behaviour:
  // "Registered Email Fallback"). Editable by Admin and by the customer in
  // the onboarding form.
  @Column({ nullable: true })
  notificationEmail: string | null;

  @Column({ nullable: true })
  contactPhone: string | null;

  // Off Page SEO > Backlinks plan chosen by the Admin: business_profile = Layer 30 only; guest_post = exactly one of Layers 31-36
  // (guestPostLayer); backlinks_1000 = Layers 37-42, 750 = 43-47, 500 = 48-51, 250 = 52-55. null = not chosen yet, so no Layer 30-55 applies.
  @Column({ type: 'varchar', length: 20, nullable: true })
  backlinkPlan: string | null;

  @Column({ type: 'int', nullable: true })
  guestPostLayer: number | null;

  // Service chosen by the customer on first login (sign-up flow): see portal/service-plans.ts. null = not chosen (admin-created / WordPress customers keep the old rules).
  @Column({ type: 'varchar', length: 30, nullable: true })
  servicePlan: string | null;

  // A customer may take several services. servicePlan is the main one; the rest are listed here (plan ids, see portal/service-plans.ts).
  // The Layers of every service the customer holds are open for him, in the Admin panel and in the customer panel.
  @Column({ type: 'simple-json', nullable: true })
  extraServices: string[] | null;

  // Layers the Admin hides from this customer's panel (Layers 1-3 are common to everyone, the Admin can hide any of them). The Admin panel still shows them.
  @Column({ type: 'simple-json', nullable: true })
  hiddenLayers: number[] | null;

  // On hold (Admin, status = paused): the date it was put on hold and the Admin's note. While on hold no bill is made, the customer panel shows no Layers
  // and the automatic work skips the customer. Resuming restarts the month cycle from the first month that had not started (see cycleShifts).
  @Column({ type: 'varchar', length: 10, nullable: true })
  holdSince: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  holdNote: string | null;

  // Month-cycle shifts made when a held account is resumed: from month fromMonth on, every month starts 'days' days later than the registration rule says.
  @Column({ type: 'simple-json', nullable: true })
  cycleShifts: { fromMonth: number; days: number }[] | null;

  // Sign-up audit (panel sign-ups only): where the request came from, so fake accounts can be traced.
  @Column({ type: 'varchar', length: 64, nullable: true })
  signupIp: string | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  signupUserAgent: string | null;

  @Column({ type: 'datetime', nullable: true })
  signupAt: Date | null;

  @Column({ nullable: true })
  address: string | null;

  // Stored as JSON text for portability across MySQL versions.
  @Column({ type: 'simple-json', nullable: true })
  competitors: string[] | null;

  @Column({ type: 'enum', enum: CustomerStatus, default: CustomerStatus.ONBOARDING })
  status: CustomerStatus;

  @Column({ nullable: true })
  assignedToUserId: string | null;

  // Temporary block of the customer's WordPress login (Profile > Account > Login access). The KP21 plugin asks the Engine
  // (GET /api/v1/wp-sync/customers/:wpUserId/access) at login and on each signed-in request and refuses a blocked customer.
  // Nothing is deleted and the Engine work continues. The reason is for the admin only.
  @Column({ type: 'boolean', default: false })
  loginBlocked: boolean;

  @Column({ type: 'varchar', length: 255, nullable: true })
  loginBlockReason: string | null;

  @Column({ type: 'datetime', nullable: true })
  loginBlockedAt: Date | null;

  // Back-dated "Member since" date sent as registered_at with the Openink network account call (YYYY-MM-DD, optional).
  @Column({ type: 'varchar', length: 10, nullable: true })
  networkRegisteredAt: string | null;

  // Saved Openink network settings for this customer (JSON): accountType, checkedOffline, commsConsent, businessReviewApproved, sendNotification.
  @Column({ type: 'text', nullable: true })
  networkOptions: string | null;

  // Decided 2026-10-06: "wp plugin will be only customer view portal" /
  // "onboarding form will be sent from engine" — new WP signups no longer
  // get WP's own onboarding form/email; the Engine owns onboarding end to
  // end instead. onboardingToken is the bearer credential for the public,
  // unauthenticated onboarding form (src/onboarding/) — set once when a
  // brand-new wp_sync customer is created, never regenerated automatically
  // (re-sharing the same link lets a customer resume/edit before they
  // finish). Null for a customer that never went through this flow
  // (manually created, or synced before this feature existed).
  @Column({ nullable: true, unique: true })
  onboardingToken: string | null;

  // Set the first time the onboarding email actually sends successfully -
  // guards against re-emailing on every future wp-sync upsert of the same
  // customer (upsertFromWp runs on more than just the first signup call).
  @Column({ type: 'datetime', nullable: true })
  onboardingEmailSentAt: Date | null;

  // Set when the customer submits the onboarding form (src/onboarding/).
  // Informational only for now - does not lock the form, since a customer
  // may legitimately need to come back and correct something.
  @Column({ type: 'datetime', nullable: true })
  onboardingCompletedAt: Date | null;

  // Full onboarding/Company-Profile data (WP: KP21_Onboarding's ~31-field
  // form — brand_name, legal_name, entity_type, founded_year, industry,
  // business_domain, sector, primary_business_category,
  // secondary_business_categories, business_model, service_area,
  // areas_served, tagline, product_short_description, mission_statement,
  // company_profile, phone, public_email, address_line_1, town, state,
  // pincode, domain, target_page, secondary_websites,
  // target_customer_segments, seed_keywords, locations, products_services,
  // competitors, dns_access_confirmed). Kept as one JSON blob rather than 31
  // columns: it maps 1:1 onto WP's own field keys (so wp-sync payloads pass
  // through unchanged) and the Admin dashboard renders/edits it generically
  // off a shared field-definition list instead of a migration per field.
  @Column({ type: 'simple-json', nullable: true })
  profile: Record<string, string | string[] | boolean> | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
