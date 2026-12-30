import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

// Decided 2026-10-06: "automatic sync of new customer as customer signup
// on wordpress, it syncs with backend engine and onboarding form will be
// sent from engine" / "now onwards every action will take place from
// admin engine, wp plugin will be only customer view portal" - the Engine
// now owns sending the onboarding email itself (previously WP's
// KP21_Notifications::onboarding() did this), not just hosting a form WP
// links to. Plain SMTP via nodemailer rather than a third-party email API,
// since no such account/key exists yet and SMTP needs only env vars - same
// "gracefully unconfigured until real credentials exist" pattern as
// WpClientService: every call is safe to make whether or not SMTP_* is set.
//
// Encryption + reply-to/cc decided 2026-10-06 (verbatim): "For SMTP you
// have not taken encryption value, add reply path to info@openinkhub.io
// and cc to info@openinkhub.cloud. All notification mail will be send as
// same rule." - SMTP_ENCRYPTION ('ssl' | 'tls'/'starttls' | 'none') picks
// the transport mode explicitly instead of inferring it only from
// SMTP_SECURE, falling back to a sane default from the port if unset.
// Every outbound email goes through deliver() below, so Reply-To
// (SMTP_REPLY_TO, default info@openinkhub.io) and Cc
// (SMTP_NOTIFICATION_CC, default info@openinkhub.cloud) apply uniformly to
// every current and future notification email without each new send
// method having to remember the rule itself.
// Email notification rule (decided 2026-12-30, supersedes the 2026-10-06 Cc): every notification is sent through Hostinger SMTP with From name
// "Openink Hub Network", the two From addresses info@openinkhub.blog and info@openinkhub.cloud used in turn (each address is its own Hostinger mailbox
// and logs in with that address and the one SMTP_PASS; if one login fails the mail is sent once from the other), Reply-To info@openinkhub.io, and no Cc.
// SMTP_HOST / SMTP_PORT / SMTP_ENCRYPTION / SMTP_PASS stay as already saved; SMTP_SENDERS and SMTP_FROM_NAME only override the two defaults.
@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly transporters = new Map<string, nodemailer.Transporter>();
  private turn = 0;

  constructor(private readonly config: ConfigService) {
    if (this.isConfigured()) {
      const port = Number(this.config.get<string>('SMTP_PORT') ?? 587);
      this.logger.log(
        `Email rule: Hostinger SMTP (host ${this.config.get<string>('SMTP_HOST')}, port ${port}, encryption: ${this.resolveEncryption(port)}), From "${this.fromName()}" using ${this.senders().join(' and ')} in turn, Reply-To ${this.replyToAddress()}, no Cc`,
      );
    }
  }

  // 'ssl' = implicit TLS from the first byte of the connection (typically
  // port 465). 'tls' = plaintext connect then STARTTLS upgrade (typically
  // port 587 or 25) - also accepts the legacy spelling 'starttls'. 'none' =
  // unencrypted, only for a local/trusted relay, never recommended for a
  // real mailbox. Falls back to SMTP_SECURE ('true' => 'ssl') for anyone
  // who set that before SMTP_ENCRYPTION existed, then to a port-based
  // default so an unset value still does something sensible.
  private resolveEncryption(port: number): 'ssl' | 'tls' | 'none' {
    const raw = (this.config.get<string>('SMTP_ENCRYPTION') || '')
      .toLowerCase()
      .trim();
    if (raw === 'ssl' || raw === 'tls' || raw === 'none') return raw;
    if (raw === 'starttls') return 'tls';
    if (this.config.get<string>('SMTP_SECURE') === 'true') return 'ssl';
    if (port === 465) return 'ssl';
    if (port === 587 || port === 25) return 'tls';
    return 'none';
  }

  // The login of every sender is its own address with the shared SMTP_PASS, so SMTP_USER is no longer needed.
  isConfigured(): boolean {
    return Boolean(this.config.get<string>('SMTP_HOST') && this.config.get<string>('SMTP_PASS'));
  }

  // The From addresses of the rule, used in turn (default: the two Openink Hub Network mailboxes).
  private senders(): string[] {
    const raw = this.config.get<string>('SMTP_SENDERS') || 'info@openinkhub.blog,info@openinkhub.cloud';
    const list = [...new Set(raw.split(/[,;\s]+/).map((x) => x.trim().toLowerCase()).filter((x) => /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(x)))];
    return list.length ? list : ['info@openinkhub.blog', 'info@openinkhub.cloud'];
  }

  /** The mailboxes of the rule, in their configured order. */
  senderAddresses(): string[] { return this.senders(); }

  /**
   * One marketing / campaign mail from a chosen mailbox (the campaign keeps the per-mailbox daily count, so there is no fallback here).
   * permanent = the server refused the recipient address itself (user unknown, invalid); auth = the mailbox login failed.
   */
  async sendMarketing(o: { to: string; subject: string; html: string; text: string; sender: string; unsubscribeUrl?: string }): Promise<{ ok: boolean; error?: string; permanent?: boolean; auth?: boolean }> {
    if (!this.isConfigured()) return { ok: false, error: 'SMTP_HOST/SMTP_PASS not configured' };
    try {
      await this.transportFor(o.sender).sendMail({
        from: { name: this.fromName(), address: o.sender },
        to: o.to,
        replyTo: this.replyToAddress(),
        subject: o.subject,
        html: o.html,
        text: o.text,
        headers: o.unsubscribeUrl ? { 'List-Unsubscribe': `<${o.unsubscribeUrl}>, <mailto:info@openinkhub.io?subject=Unsubscribe>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : undefined,
      });
      this.logger.log(`Campaign mail sent to ${o.to} from ${o.sender}`);
      return { ok: true };
    } catch (err: any) {
      const code = Number(err?.responseCode) || 0;
      const auth = err?.code === 'EAUTH' || code === 535;
      const refused = String(err?.command || '') === 'RCPT TO' || err?.code === 'EENVELOPE' || (Array.isArray(err?.rejected) && err.rejected.length > 0);
      const permanent = !auth && refused && [550, 551, 553].includes(code);
      const msg = String(err?.response || err?.message || err).replace(/\s+/g, ' ').slice(0, 250);
      this.logger.error(`Campaign mail to ${o.to} from ${o.sender} failed: ${msg}`);
      return { ok: false, error: msg, permanent, auth };
    }
  }

  private fromName(): string {
    return (this.config.get<string>('SMTP_FROM_NAME') || '').replace(/["<>\r\n]/g, ' ').replace(/\s+/g, ' ').trim() || 'Openink Hub Network';
  }

  private replyToAddress(): string {
    return this.config.get<string>('SMTP_REPLY_TO') || 'info@openinkhub.io';
  }

  private transportFor(sender: string): nodemailer.Transporter {
    let t = this.transporters.get(sender);
    if (!t) {
      const port = Number(this.config.get<string>('SMTP_PORT') ?? 587);
      const encryption = this.resolveEncryption(port);
      t = nodemailer.createTransport({
        host: this.config.get<string>('SMTP_HOST'),
        port,
        secure: encryption === 'ssl',
        requireTLS: encryption === 'tls',
        auth: { user: sender, pass: this.config.get<string>('SMTP_PASS') },
        // Never wait forever on a mail server that does not answer.
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 20000,
      });
      this.transporters.set(sender, t);
    }
    return t;
  }

  // Every outbound notification email goes through here, so the rule (From name, the two From addresses in turn, Reply-To, no Cc) applies uniformly - a
  // future notification method just builds subject/html/text and calls this. Returns true only on a confirmed send.
  private async deliver(opts: {
    to: string;
    subject: string;
    html: string;
    text: string;
  }): Promise<boolean> {
    if (!this.isConfigured()) {
      this.logger.warn(
        `Email to ${opts.to} ("${opts.subject}") skipped - SMTP_HOST/SMTP_PASS not configured`,
      );
      return false;
    }
    const senders = this.senders();
    const start = this.turn++ % senders.length;
    for (let i = 0; i < senders.length; i++) {
      const sender = senders[(start + i) % senders.length];
      try {
        await this.transportFor(sender).sendMail({
          from: { name: this.fromName(), address: sender },
          to: opts.to,
          replyTo: this.replyToAddress(),
          subject: opts.subject,
          html: opts.html,
          text: opts.text,
        });
        this.logger.log(`Email sent to ${opts.to} ("${opts.subject}") from ${sender}`);
        return true;
      } catch (err) {
        this.logger.error(`Email to ${opts.to} ("${opts.subject}") from ${sender} failed: ${err}`);
      }
    }
    return false;
  }

  // Returns true only on a confirmed send - callers use this to decide
  // whether to stamp onboardingEmailSentAt, so an unconfigured/failed send
  // is retried on the next sync rather than silently marked as done.
  async sendOnboardingEmail(
    toEmail: string,
    companyName: string,
    onboardingUrl: string,
    resend = false,
    account: { username?: string | null; loginUrl?: string | null } = {},
    lightSlots = 0,
    guest = false,
    unique = false,
  ): Promise<boolean> {
    const loginText = account.username
      ? `\n\nYour username: ${account.username}\nYou can also sign in with your email address.${account.loginUrl ? '\nLog in: ' + account.loginUrl : ''}`
      : '';
    const READY_TEXT = '\n\nHave ready (fields marked * are mandatory; where a field has an NA box you may tick it if it truly does not apply):\n- Business: legal and brand name, entity type, category, address, about text, tagline, products/services, keywords, competitor domains\n- Business logo: a link or upload (PNG, JPG or WebP, up to 2 MB)\n- Registration: GST / CIN / Udyam number if your business is registered, otherwise choose Not registered\n- At least one https social profile link\n- Primary contact (also used for your author profile on the Openink network): full name, designation, 10-digit mobile / WhatsApp, and (all mandatory) age confirmation, bio (50-1000 characters), qualification, experience, expertise, LinkedIn profile link (personal linkedin.com/in/... or company linkedin.com/company/...) and a photo\n- Founder Q&A (7 short questions about why you started the business, what you offer and what sets you apart): 40-120 words each, maximum 700 characters\n- Fields needed for your public author and business pages cannot be NA\n\nSave each of the 8 sections with its own button, then press Submit profile at the bottom. The profile is only marked complete when every mandatory field is filled.';
    const LIGHT_TEXT = `\n\nHave ready (all fields are mandatory):\n- Your author details for the Openink network: full name, designation, 10-digit mobile / WhatsApp, brand name, age confirmation, bio (50-1000 characters), qualification, experience, expertise, LinkedIn profile link (personal linkedin.com/in/... or company linkedin.com/company/...) and a photo${guest ? '\n- Your business details: industry, business domain, sector, primary and secondary business categories, business model, service area, areas served, country, state and town / city' : ''}\n- ${lightSlots} page${lightSlots === 1 ? '' : 's'} of your website (full https links) that we should build links to (${unique ? 'every page must be different' : 'the same page may be repeated'})\n- ${lightSlots} seed keyword${lightSlots === 1 ? '' : 's'} (${unique ? 'every keyword must be different' : 'the same keyword may be repeated'})\n\nSave each section with its own button, then press Submit profile at the bottom.`;
    // resend = an admin sending the link again so the customer can finish or
    // update the profile. The form opens pre-filled with what is already saved.
    return this.deliver({
      to: toEmail,
      subject: resend
        ? 'Openink Hub - review and update your business profile'
        : 'Welcome to Openink Hub - complete your business profile',
      html: this.renderOnboardingHtml(companyName, onboardingUrl, resend, account, lightSlots, guest, unique),
      text: lightSlots
        ? `${resend ? 'Hello!\n\nPlease review and complete your details here:' : 'Welcome to Openink Hub!\n\nComplete your details here:'}\n${onboardingUrl}${LIGHT_TEXT}\n\nThis link is unique to your account - no need to create a separate login.${loginText}`
        : resend
        ? `Hello!\n\nPlease review and complete your business profile here:\n${onboardingUrl}\n\nThe details we already have are filled in. Update anything and save. Fields marked * are mandatory, and the profile is marked complete only when all are filled.${READY_TEXT}\n\nThis link is unique to your account - no need to create a separate login.${loginText}`
        : `Welcome to Openink Hub!\n\nComplete your business profile here:\n${onboardingUrl}${READY_TEXT}\n\nThis link is unique to your account - no need to create a separate login.${loginText}`,
    });
  }

  // Password reset link (never copied to anyone: the link alone lets someone set the password).
  async sendPasswordResetEmail(toEmail: string, name: string, link: string): Promise<boolean> {
    const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const html = `<!doctype html><html><body style="margin:0;padding:0;background:#f4f5f7;font-family:Arial,Helvetica,sans-serif;"><table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 0;"><tr><td align="center"><table width="520" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px;overflow:hidden;"><tr><td style="background:#12264A;padding:24px 32px;"><span style="color:#ffffff;font-size:20px;font-weight:bold;">Openink Hub</span></td></tr><tr><td style="padding:32px;"><h1 style="font-size:20px;margin:0 0 16px;color:#12264A;">Reset your password</h1><p style="font-size:15px;line-height:1.6;color:#374151;margin:0 0 20px;">Hello ${esc(name || 'there')}, we received a request to reset the password of your Openink Hub account. The link works once and for one hour.</p><p style="text-align:center;margin:0 0 24px;"><a href="${esc(link)}" style="display:inline-block;background:#12264A;color:#ffffff;text-decoration:none;padding:12px 28px;border-radius:6px;font-size:15px;font-weight:bold;">Choose a new password</a></p><p style="font-size:13px;line-height:1.6;color:#6b7280;margin:0 0 12px;">If the button does not work, copy this address into your browser:<br>${esc(link)}</p><p style="font-size:13px;line-height:1.6;color:#6b7280;margin:0;">If you did not ask for this, ignore this email: your password stays as it is.</p></td></tr></table></td></tr></table></body></html>`;
    return this.deliver({
      to: toEmail,
      subject: 'Openink Hub - reset your password',
      html,
      text: `Hello ${name || 'there'},\n\nWe received a request to reset the password of your Openink Hub account. Choose a new password here (one use, valid for one hour):\n${link}\n\nIf you did not ask for this, ignore this email: your password stays as it is.`,
    });
  }

  // "Your SEO report is ready" - sent once per audit run after the report (incl. research) is generated.
  async sendReportReadyEmail(
    toEmail: string,
    companyName: string,
    website: string,
    portalUrl: string | null = null,
  ): Promise<boolean> {
    const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const name = companyName || 'there';
    const site = website ? ` for ${website}` : '';
    const button = portalUrl
      ? `<p style="text-align:center;margin:0 0 24px;"><a href="${esc(portalUrl)}" style="display:inline-block;background:#111827;color:#ffffff;text-decoration:none;padding:12px 28px;border-radius:6px;font-size:15px;">Open your SEO report</a></p>`
      : '';
    const html = `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#f4f5f7;font-family:Arial,Helvetica,sans-serif;">
    <table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 0;">
      <tr><td align="center">
        <table width="520" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px;overflow:hidden;">
          <tr><td style="background:#111827;padding:24px 32px;"><span style="color:#ffffff;font-size:20px;font-weight:bold;">Openink Hub</span></td></tr>
          <tr><td style="padding:32px;">
            <h1 style="font-size:20px;margin:0 0 16px;color:#111827;">Your SEO report is ready</h1>
            <p style="font-size:15px;line-height:1.6;color:#374151;margin:0 0 20px;">Hello ${esc(name)}, your SEO report${esc(site)} has been generated. It lists every page of your website with its H1 keyword, meta title and meta description, followed by the audit findings and our suggestions.</p>
            ${button}
            <p style="font-size:13px;line-height:1.6;color:#6b7280;margin:0;">Sign in to your Openink Hub account to view the full report.</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
    const text = `Hello ${name},\n\nYour SEO report${site} has been generated. It lists every page of your website with its H1 keyword, meta title and meta description, followed by the audit findings and our suggestions.\n${portalUrl ? `\nOpen your report: ${portalUrl}\n` : '\nSign in to your Openink Hub account to view the full report.\n'}`;
    return this.deliver({ to: toEmail, subject: `Your SEO report is ready${companyName ? ' - ' + companyName : ''}`, html, text });
  }

  private renderOnboardingHtml(
    companyName: string,
    onboardingUrl: string,
    resend = false,
    account: { username?: string | null; loginUrl?: string | null } = {},
    lightSlots = 0,
    guest = false,
    unique = false,
  ): string {
    const safeName = companyName
      ? companyName.replace(/</g, '&lt;').replace(/>/g, '&gt;')
      : 'there';
    const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    const loginHtml = account.username
      ? `<table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;"><tr><td style="background:#f3f4f6;border-radius:6px;padding:14px 16px;font-size:14px;color:#374151;">` +
        `Your username: <b style="font-size:16px;color:#111827;">${esc(account.username)}</b><br>` +
        `You can also sign in with your email address.` +
        (account.loginUrl ? ` <a href="${esc(account.loginUrl)}" style="color:#2563eb;">Log in</a>` : '') +
        `</td></tr></table>`
      : '';
    return `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#f4f5f7;font-family:Arial,Helvetica,sans-serif;">
    <table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 0;">
      <tr><td align="center">
        <table width="520" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px;overflow:hidden;">
          <tr><td style="background:#111827;padding:24px 32px;">
            <span style="color:#ffffff;font-size:20px;font-weight:bold;">Openink Hub</span>
          </td></tr>
          <tr><td style="padding:32px;">
            <h1 style="font-size:20px;margin:0 0 16px;color:#111827;">${resend ? 'Hello' : 'Welcome'}, ${safeName}!</h1>
            <p style="font-size:15px;line-height:1.6;color:#374151;margin:0 0 20px;">
              ${
                resend
                  ? 'Please review and complete your business profile. The details we already have are filled in - update anything and save. Fields marked * are mandatory, and your profile is marked complete only when all of them are filled.'
                  : lightSlots ? 'Your account is ready. The last step is a few short details so we can start your work - have the items below ready first.' : 'Your account is ready. The last step is telling us about your business so we can start your SEO work - have the items below ready first.'
              }
            </p>
            <p style="text-align:center;margin:0 0 24px;">
              <a href="${onboardingUrl}" style="display:inline-block;background:#111827;color:#ffffff;
                text-decoration:none;padding:12px 28px;border-radius:6px;font-size:15px;">
                Complete your business profile
              </a>
            </p>
            ${loginHtml}
            ${lightSlots ? `<table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;"><tr><td style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:6px;padding:14px 16px;font-size:13px;line-height:1.6;color:#374151;">
              <b>Have ready</b> (all fields are mandatory):<br>
              &bull; <b>Your author details</b> for the Openink network: full name, designation, 10-digit mobile / WhatsApp, brand name, age confirmation, bio (50-1000 characters), qualification, experience, expertise, LinkedIn profile link (personal linkedin.com/in/... or company linkedin.com/company/...) and a photo<br>
              ${guest ? '&bull; <b>Your business details</b>: industry, business domain, sector, primary and secondary business categories, business model, service area, areas served, country, state and town / city<br>' : ''}
              &bull; <b>${lightSlots} page${lightSlots === 1 ? '' : 's'} of your website</b> (full https links) that we should build links to (${unique ? 'every page must be different' : 'the same page may be repeated'})<br>
              &bull; <b>${lightSlots} seed keyword${lightSlots === 1 ? '' : 's'}</b> (${unique ? 'every keyword must be different' : 'the same keyword may be repeated'})<br><br>
              Save each section with its own button, then press <b>Submit profile</b> at the bottom.
            </td></tr></table>` : `<table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;"><tr><td style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:6px;padding:14px 16px;font-size:13px;line-height:1.6;color:#374151;">
              <b>Have ready</b> (fields marked * are mandatory; where a field has an NA box you may tick it if it truly does not apply):<br>
              &bull; <b>Business:</b> legal and brand name, entity type, category, address, about text, tagline, products/services, keywords, competitor domains<br>
              &bull; <b>Business logo:</b> a link or an upload (PNG, JPG or WebP, up to 2 MB)<br>
              &bull; <b>Registration:</b> GST / CIN / Udyam number if registered, otherwise choose &quot;Not registered&quot;<br>
              &bull; <b>Social:</b> at least one https profile link<br>
              &bull; <b>Primary contact</b> (also used for your author profile on the Openink network): full name, designation, 10-digit mobile / WhatsApp, and (all mandatory) age confirmation, bio (50-1000 characters), qualification, experience, expertise, LinkedIn profile link (personal linkedin.com/in/... or company linkedin.com/company/...) and a photo<br>
              &bull; <b>Founder Q&amp;A</b> (7 short questions: why you started the business, what you offer, what sets you apart): 40-120 words each, maximum 700 characters<br>
              Fields needed for your public author and business pages cannot be NA.<br><br>
              Save each of the 8 sections with its own button, then press <b>Submit profile</b> at the bottom. The profile is marked complete only when every mandatory field is filled.
            </td></tr></table>`}
            <p style="font-size:13px;line-height:1.6;color:#6b7280;margin:0;">
              This link is unique to your account - no separate login needed. You can come back
              and update these details any time.
            </p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
  }
}
