import { createHmac, createPrivateKey, KeyObject, sign } from 'crypto';
import { readFileSync } from 'fs';

// Signing for the Openink network API (plugin 4.18.8+): every call carries
//   X-Openink-Timestamp: unix seconds (sites accept +-5 minutes)
//   X-Openink-Signature-Ed25519: base64( Ed25519( timestamp.METHOD.path.body ) )   <- preferred (plugin 4.18.11+)
//   X-Openink-Signature:        hex( HMAC-SHA256( shared secret, same text ) )      <- older sites
// `path` is the REST path without /wp-json, e.g. /openink/v1/accounts. The private key never leaves this server's
// environment: OPENINK_NETWORK_PRIVATE_KEY (base64 from openink-keygen.php) or OPENINK_NETWORK_PRIVATE_KEY_FILE.
const PKCS8_ED25519 = Buffer.from('302e020100300506032b657004220420', 'hex');

export type Credential = { kind: 'ed25519'; key: KeyObject } | { kind: 'hmac'; secret: string };

export function loadCredential(env: NodeJS.ProcessEnv = process.env): Credential | null {
  let b64 = (env.OPENINK_NETWORK_PRIVATE_KEY || '').trim();
  const file = (env.OPENINK_NETWORK_PRIVATE_KEY_FILE || '').trim();
  if (!b64 && file) {
    try { b64 = readFileSync(file, 'utf8').trim(); } catch { /* unreadable file = not configured */ }
  }
  if (b64) {
    const raw = Buffer.from(b64, 'base64');
    // libsodium secret key = 32-byte seed + 32-byte public key (64 bytes); a bare 32-byte seed also works.
    if (raw.length !== 64 && raw.length !== 32) throw new Error('OPENINK_NETWORK_PRIVATE_KEY is not a valid key from openink-keygen.php.');
    return { kind: 'ed25519', key: createPrivateKey({ key: Buffer.concat([PKCS8_ED25519, raw.subarray(0, 32)]), format: 'der', type: 'pkcs8' }) };
  }
  const secret = env.OPENINK_NETWORK_API_SECRET || '';
  if (secret.length >= 32) return { kind: 'hmac', secret };
  return null;
}

export function signedHeaders(method: string, path: string, body: string, cred: Credential, now: number = Math.floor(Date.now() / 1000)): Record<string, string> {
  const ts = String(now);
  const msg = `${ts}.${method.toUpperCase()}.${path}.${body}`;
  const h: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Openink-Timestamp': ts };
  if (cred.kind === 'ed25519') h['X-Openink-Signature-Ed25519'] = sign(null, Buffer.from(msg, 'utf8'), cred.key).toString('base64');
  else h['X-Openink-Signature'] = createHmac('sha256', cred.secret).update(msg).digest('hex');
  return h;
}
