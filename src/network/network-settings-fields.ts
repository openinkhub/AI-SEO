// The settings the admin keeps in the Engine for the network sites. `site` is the key the sites' settings call expects
// (openink-network-client.php, openink_push_settings); null = kept in the Engine but not sent.
export interface SettingField {
  name: string; label: string; site: string | null; secret: boolean; required: boolean; hint?: string; def?: string;
  check?: (v: string) => string | null; // returns an error text
}

const email = (v: string) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? null : 'must be a valid email address');
const https = (v: string) => (/^https:\/\/[^\s]+$/i.test(v) ? null : 'must be an https link');
const httpsOrOff = (v: string) => (v === 'off' || /^https:\/\/[^\s]+$/i.test(v) ? null : 'an https link, or the word off');
const slug = (v: string) => (/^[A-Za-z0-9_]{1,80}$/.test(v) ? null : 'letters, digits and _ only');
const secret = (v: string) => (v.length >= 6 && v.length <= 400 ? null : 'looks too short');

export const ENGINE_NOTICE_URL = `${(process.env.ENGINE_PUBLIC_URL || 'https://engine.openinkhub.cloud').replace(/\/+$/, '')}/api/v1/network-notice`;

export const SETTING_FIELDS: SettingField[] = [
  { name: 'smtp_password', label: 'Mailbox password (hPanel → Emails)', site: 'smtp_password', secret: true, required: true, check: secret },
  { name: 'sms_api_key', label: 'APITxT API key (SMS OTP)', site: 'sms_api_key', secret: true, required: true, check: secret },
  { name: 'whatsapp_endpoint', label: 'WhatsApp endpoint', site: 'whatsapp_endpoint', secret: false, required: true, def: 'https://automate.openinkhub.io/api/v2/whatsapp-business/messages', check: https },
  { name: 'whatsapp_phone_id', label: 'WhatsApp phone ID', site: 'whatsapp_phone_id', secret: false, required: true, check: (v) => (/^[A-Za-z0-9_-]{3,40}$/.test(v) ? null : 'letters, digits, - and _ only') },
  { name: 'whatsapp_notify_template', label: 'WhatsApp notification template', site: 'whatsapp_notify_template', secret: false, required: true, check: slug },
  { name: 'whatsapp_otp_template', label: 'WhatsApp OTP template (one variable {{1}} = the code)', site: 'whatsapp_otp_template', secret: false, required: true, def: 'otp_verification', check: slug },
  { name: 'whatsapp_api_key', label: 'WhatsApp API key', site: 'whatsapp_api_key', secret: true, required: true, check: secret },
  { name: 'whatsapp_otp_language', label: 'WhatsApp OTP template language', site: 'whatsapp_otp_language', secret: false, required: false, def: 'en_US', check: (v) => (/^[a-z]{2}(_[A-Z]{2})?$/.test(v) ? null : 'like en_US') },
  // Optional (client README, plugin 4.18.15+). Left empty = not sent, the site keeps its own value / automatic choice.
  { name: 'whatsapp_otp_button', label: 'WhatsApp OTP "Copy code" button (yes / no)', site: 'whatsapp_otp_button', secret: false, required: false, def: 'yes',
    hint: 'yes sends the code to the template\'s Copy code button too (Meta needs this for Authentication templates); no for a plain template.', check: (v) => (/^(yes|no)$/.test(v) ? null : 'yes or no') },
  { name: 'whatsapp_format', label: 'WhatsApp request format (meta / wrapper)', site: 'whatsapp_format', secret: false, required: false,
    hint: 'Leave empty for automatic: meta for graph.facebook.com endpoints, otherwise wrapper. Meta format uses the permanent access token as the API key.', check: (v) => (/^(meta|wrapper)$/.test(v) ? null : 'meta or wrapper') },
  { name: 'whatsapp_notify_language', label: 'WhatsApp notification template language', site: 'whatsapp_notify_language', secret: false, required: false, def: 'en', check: (v) => (/^[a-z]{2}(_[A-Z]{2})?$/.test(v) ? null : 'like en') },
  // SEO audit reports (plugin 4.18.21+): where a site posts its "report ready" notice. Pushed with the other values; "off" stops notices
  // (the Engine still collects everything with its regular sweep). Empty = the Engine's own address below.
  { name: 'engine_notify_url', label: 'Report-ready notice address (the Engine)', site: 'engine_notify_url', secret: false, required: false, def: ENGINE_NOTICE_URL,
    hint: 'Sites post a short "report ready" notice here after their SEO checks. Leave empty to use the Engine address; type off to stop notices.', check: httpsOrOff },
];
