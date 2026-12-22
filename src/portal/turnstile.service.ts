import { Injectable, Logger } from '@nestjs/common';

// Cloudflare Turnstile (free bot check) for the customer sign-in and sign-up. Off until TURNSTILE_SECRET is set in the server
// environment, so nothing breaks before the keys exist. A wrong secret is reported in the log and the check is skipped, so a
// mistake in the setting can never lock every customer out.
@Injectable()
export class TurnstileService {
  private readonly log = new Logger('Turnstile');
  enabled(): boolean { return !!process.env.TURNSTILE_SECRET; }

  async verify(token: unknown, ip?: string): Promise<boolean> {
    const secret = process.env.TURNSTILE_SECRET;
    if (!secret) return true;
    const t = typeof token === 'string' ? token.trim() : '';
    if (!t || t.length > 2048) return false;
    try {
      const body = new URLSearchParams({ secret, response: t });
      if (ip && ip !== 'unknown') body.set('remoteip', ip);
      const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body, signal: AbortSignal.timeout(8000) });
      const j: any = await res.json().catch(() => null);
      if (j?.success === true) return true;
      const codes: string[] = Array.isArray(j?.['error-codes']) ? j['error-codes'] : [];
      if (codes.some((c) => c === 'invalid-input-secret' || c === 'missing-input-secret')) { this.log.error('TURNSTILE_SECRET is not accepted by Cloudflare: the bot check is skipped until it is corrected.'); return true; }
      return false;
    } catch (e: any) {
      this.log.warn(`Turnstile check could not be completed: ${e?.message}`);
      return false;
    }
  }
}
