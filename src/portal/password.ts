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

// Rules for a new customer password (sign-up): at least 10 characters (72 is bcrypt's limit), one lowercase letter, one capital letter, one number
// and one special character; not a well-known password and not made of the email's name. The sign-up form shows the same list.
export const PASSWORD_RULES = ['At least 10 characters', 'One lowercase letter (a-z)', 'One capital letter (A-Z)', 'One number (0-9)', 'One special character, for example ! @ # $ % & *'];
const COMMON = new Set(['password1234', 'password123!', 'qwerty12345', 'qwertyuiop1', '1234567890a', 'abc1234567', 'iloveyou123', 'welcome1234', 'welcome123!', 'admin12345', 'letmein1234', 'changeme123', 'password@123', 'passw0rd123', 'openinkhub1', 'openinkhub123', 'india@12345', 'india12345', 'test123456', 'abcd123456', 'a1234567890', 'password@1234', 'password#123', 'welcome@123', 'admin@12345', 'qwerty@12345']);
export function passwordProblem(password: string, email = ''): string | null {
  if (password.length < 10) return 'The password needs at least 10 characters.';
  if (password.length > 72) return 'The password can be at most 72 characters.';
  const miss: string[] = [];
  if (!/[a-z]/.test(password)) miss.push('a lowercase letter');
  if (!/[A-Z]/.test(password)) miss.push('a capital letter');
  if (!/\d/.test(password)) miss.push('a number');
  if (!/[^A-Za-z0-9\s]/.test(password)) miss.push('a special character (for example ! @ # $ % & *)');
  if (miss.length) return `The password also needs ${miss.join(', ')}.`;
  if (/\s/.test(password)) return 'The password must not contain spaces.';
  if (/^(.)\1+$/.test(password) || COMMON.has(password.toLowerCase())) return 'That password is too easy to guess. Choose another one.';
  const name = email.split('@')[0].toLowerCase().replace(/[^a-z0-9]/g, '');
  if (name.length >= 4 && password.toLowerCase().replace(/[^a-z0-9]/g, '').includes(name)) return 'The password must not contain your email name.';
  return null;
}
