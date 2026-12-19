import { createHmac } from 'crypto';
import * as bcrypt from 'bcryptjs';

// WordPress 6.8+ stores "$wp" + bcrypt(base64(HMAC-SHA384(password, "wp-sha384"))). Older WP "$P$" (phpass) hashes are not supported here.
export type HashKind = 'wp' | 'bcrypt';

export function hashKindOf(hash: string): HashKind | null {
  if (hash.startsWith('$wp$2')) return 'wp';
  if (/^\$2[aby]\$/.test(hash)) return 'bcrypt';
  return null;
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  if (!password || password.length > 4096) return false;
  const kind = hashKindOf(hash);
  try {
    if (kind === 'wp') {
      const pre = createHmac('sha384', 'wp-sha384').update(password).digest('base64');
      return await bcrypt.compare(pre, hash.slice(3));
    }
    if (kind === 'bcrypt') return await bcrypt.compare(password, hash);
  } catch { /* malformed hash */ }
  return false;
}

export const hashPassword = (password: string) => bcrypt.hash(password, 12);
