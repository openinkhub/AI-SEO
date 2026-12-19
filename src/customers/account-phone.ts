// The account phone (mobile / WhatsApp) asked at signup and shown in Layer 1 "ACT Account Registration".
// Stored as "+<country code><number>" digits only, e.g. +919876543210. Mirrors KP21_Identity::normalize_phone() in the WP plugin.
// "+44 7911 123456" -> +447911123456; "98765 43210" and "09876543210" and "919876543210" -> +919876543210 (India is the default);
// any other number needs its + country code. Returns '' when it does not look like a phone number.
export function normalizeAccountPhone(raw: unknown): string {
  const s = raw == null ? '' : String(raw).trim();
  if (!s) return '';
  const digits = s.replace(/\D/g, '');
  if (s.startsWith('+')) return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : '';
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `+91${digits.slice(1)}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return '';
}
export const ACCOUNT_PHONE_MESSAGE = 'Enter the phone number with its country code, e.g. +91 98765 43210.';
