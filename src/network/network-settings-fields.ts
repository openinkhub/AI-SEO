// The settings the admin keeps in the Engine for the network sites. `site` is the key the sites' settings call expects
// (openink-network-client.php, openink_push_settings); null = kept in the Engine but not sent yet (its site key is not
// confirmed, so it is never guessed).
export interface SettingField {
  name: string; label: string; site: string | null; secret: boolean; required: boolean; hint?: string; def?: string;
  check?: (v: string) => string | null; // returns an error text
}

const email = (v: string) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? null : 'must be a valid email address');
const https = (v: string) => (/^https:\/\/[^\s]+$/i.test(v) ? null : 'must be an https link');
const slug = (v: string) => (/^[A-Za-z0-9_]{1,80}$/.test(v) ? null : 'letters, digits and _ only');
const secret = (v: string) => (v.length >= 6 && v.length <= 400 ? null : 'looks too short');

export const SETTING_FIELDS: SettingField[] = [
  { name: 'smtp_password', label: 'Mailbox password (hPanel → Emails)', site: 'smtp_password', secret: true, required: true, check: secret },
  { name: 'sms_api_key', label: 'APITxT API key (SMS OTP)', site: 'sms_api_key', secret: true, required: true, check: secret },
  { name: 'publisher_notify_email', label: 'New Publisher submission notify email', site: null, secret: false, required: true, check: email,
    hint: 'Saved here. Not sent to the sites yet: the plugin setting name for this value still has to be confirmed.' },
  { name: 'whatsapp_endpoint', label: 'WhatsApp endpoint', site: 'whatsapp_endpoint', secret: false, required: true, check: https },
  { name: 'whatsapp_phone_id', label: 'WhatsApp phone ID', site: 'whatsapp_phone_id', secret: false, required: true, check: (v) => (/^[A-Za-z0-9_-]{3,40}$/.test(v) ? null : 'letters, digits, - and _ only') },
  { name: 'whatsapp_notify_template', label: 'WhatsApp notification template', site: 'whatsapp_notify_template', secret: false, required: true, check: slug },
  { name: 'whatsapp_otp_template', label: 'WhatsApp OTP template (one variable {{1}} = the code)', site: 'whatsapp_otp_template', secret: false, required: true, def: 'otp_verification', check: slug },
  { name: 'whatsapp_api_key', label: 'WhatsApp API key', site: 'whatsapp_api_key', secret: true, required: true, check: secret },
  { name: 'whatsapp_otp_language', label: 'WhatsApp OTP template language', site: 'whatsapp_otp_language', secret: false, required: false, def: 'en_US', check: (v) => (/^[a-z]{2}(_[A-Z]{2})?$/.test(v) ? null : 'like en_US') },
];
