import { HttpException, HttpStatus } from '@nestjs/common';

// Limits on wrong passwords for the customer sign-in. In memory (a restart clears them, which is acceptable: it only ever lets a
// person try again). Three limits, so that neither one person's mistakes nor a bot with many addresses gets through:
//  - one login from one address: 6 wrong passwords in 15 minutes -> blocked for the rest of the window
//  - one login from anywhere: 20 wrong passwords in 15 minutes -> locked for 15 minutes (a bot spreading over many addresses)
//  - one address, any login: 30 wrong passwords in 15 minutes -> blocked (a bot trying many logins)
export const LOGIN_LIMITS = { windowMs: 15 * 60_000, perPair: 6, perAccount: 20, perIp: 30 };

type Slot = { n: number; first: number };
const TOO_MANY = 'Too many attempts. Try again in a few minutes.';

export class LoginLimiter {
  private readonly pair = new Map<string, Slot>();
  private readonly account = new Map<string, Slot>();
  private readonly ip = new Map<string, Slot>();

  private live(m: Map<string, Slot>, key: string, now: number): Slot | undefined {
    const s = m.get(key);
    if (s && now - s.first >= LOGIN_LIMITS.windowMs) { m.delete(key); return undefined; }
    return s;
  }
  private bump(m: Map<string, Slot>, key: string, now: number) {
    const s = this.live(m, key, now);
    if (s) s.n++; else m.set(key, { n: 1, first: now });
    if (m.size > 20000) for (const [k, v] of m) if (now - v.first >= LOGIN_LIMITS.windowMs) m.delete(k);
  }

  // Throws 429 when this login / address is over a limit. Called before the password is looked at.
  assertAllowed(account: string, ip: string, now = Date.now()) {
    const L = LOGIN_LIMITS;
    if ((this.live(this.pair, `${account}|${ip}`, now)?.n ?? 0) >= L.perPair
      || (this.live(this.account, account, now)?.n ?? 0) >= L.perAccount
      || (this.live(this.ip, ip, now)?.n ?? 0) >= L.perIp) throw new HttpException(TOO_MANY, HttpStatus.TOO_MANY_REQUESTS);
  }
  failed(account: string, ip: string, now = Date.now()) { this.bump(this.pair, `${account}|${ip}`, now); this.bump(this.account, account, now); this.bump(this.ip, ip, now); }
  succeeded(account: string, ip: string) { this.pair.delete(`${account}|${ip}`); }
}
