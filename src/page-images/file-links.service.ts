import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';
import { isPrivateKey } from './storage.service';

// Short-lived signed links for private documents (invoices, audit evidence files).
// The document stays in the private bucket; a link only lets the app stream it until the link expires.
//   {base}/api/v1/files/{token}      token = base64url(payload) + '.' + HMAC-SHA256
// Admin panel links are short (minutes) and relative to the app; customer links are absolute and
// a little longer (the WordPress panel lists them on page load, so a refresh gives a fresh link).
export const ADMIN_LINK_SECONDS = 5 * 60;
export const ADMIN_LIST_LINK_SECONDS = 30 * 60;
export const CUSTOMER_LINK_SECONDS = 60 * 60;

interface Payload {
  k: string; // storage key
  n: string; // file name shown on download
  e: number; // expiry, epoch seconds
}

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');

@Injectable()
export class FileLinksService {
  private secret(): string {
    const s = process.env.FILE_LINK_SECRET || process.env.API_KEYS_SECRET || process.env.JWT_SECRET;
    if (!s) throw new BadRequestException('Signed document links need FILE_LINK_SECRET (or JWT_SECRET) to be set on the server.');
    return s;
  }

  private mac(body: string): string {
    return b64(createHmac('sha256', this.secret()).update(body).digest());
  }

  // Path (relative) or full URL (absolute) that opens the private file until it expires.
  link(storageKey: string, fileName: string | null, ttlSeconds: number, absolute = false): string {
    if (!isPrivateKey(storageKey)) throw new BadRequestException('Not a private document.');
    const body = b64(JSON.stringify({ k: storageKey, n: (fileName || 'document').slice(0, 200), e: Math.floor(Date.now() / 1000) + ttlSeconds } as Payload));
    const path = `/api/v1/files/${body}.${this.mac(body)}`;
    if (!absolute) return path;
    const base = process.env.ENGINE_PUBLIC_URL?.replace(/\/+$/, '') || 'https://engine.openinkhub.cloud';
    return `${base}${path}`;
  }

  verify(token: string): Payload {
    const [body, sig] = String(token || '').split('.');
    if (!body || !sig) throw new ForbiddenException('Invalid link.');
    const expect = this.mac(body);
    const a = Buffer.from(sig);
    const b = Buffer.from(expect);
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new ForbiddenException('Invalid link.');
    let p: Payload;
    try {
      p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    } catch {
      throw new ForbiddenException('Invalid link.');
    }
    if (!p.k || !isPrivateKey(p.k) || p.k.includes('..')) throw new ForbiddenException('Invalid link.');
    if (!p.e || p.e < Math.floor(Date.now() / 1000)) throw new ForbiddenException('This link has expired. Open the page again to get a new one.');
    return p;
  }
}
