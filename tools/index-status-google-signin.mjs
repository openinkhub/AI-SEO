#!/usr/bin/env node
// One-time Google sign-in for the Engine's indexing check (Search Console URL Inspection, read-only).
// Run it ON THE SERVER, as the user that owns the Engine env file:
//
//   node tools/index-status-google-signin.mjs                      (env file: /home/openink/aiseo-engine.env)
//   node tools/index-status-google-signin.mjs --env /path/to/env
//   node tools/index-status-google-signin.mjs --sitemaps           (also allow submitting sitemaps: full Search Console scope)
//
// What it does:
//   1. Reads GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET from the Engine env file (you set them there yourself).
//   2. Prints a Google sign-in link. Open it in your own browser and sign in as the Search Console account (openink.in@gmail.com).
//   3. Google then sends the browser to http://localhost:8765/callback?code=... : that page will not open (nothing runs on your PC).
//      Copy the FULL address from the browser's address bar and paste it back here.
//   4. The script exchanges the code for a refresh token and writes GOOGLE_SEARCH_CONSOLE_REFRESH_TOKEN into the same env file
//      (file mode kept, owner kept). The token is never printed, never logged and never leaves this server except to Google.
//   5. Restart the Engine so it reads the new value.
// Read-only scope by default (webmasters.readonly); --sitemaps asks for the full scope so sitemaps can be submitted.
// Google's Indexing API is NOT used.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

export const SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';
// Submitting sitemaps is a write in Search Console, so it needs the full scope. Ask for it only with --sitemaps.
export const SCOPE_SITEMAPS = 'https://www.googleapis.com/auth/webmasters';
export const DEFAULT_ENV = '/home/openink/aiseo-engine.env';
export const DEFAULT_REDIRECT = 'http://localhost:8765/callback';

// ---- env file helpers (pure) ----
export function readEnvValue(text, key) {
  const m = new RegExp(`^${key}=(.*)$`, 'm').exec(text.replace(/\r\n/g, '\n'));
  if (!m) return '';
  let v = m[1].trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  return v;
}
// Replace the KEY= line (or add it at the end); every other line stays exactly as it was.
export function upsertEnv(text, key, value) {
  const crlf = text.includes('\r\n');
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const re = new RegExp(`^${key}=`);
  let done = false;
  const out = lines.map((l) => { if (re.test(l)) { done = true; return `${key}=${value}`; } return l; });
  if (!done) { if (out.length && out[out.length - 1] === '') out.splice(out.length - 1, 0, `${key}=${value}`); else out.push(`${key}=${value}`); }
  let s = out.join('\n'); if (!s.endsWith('\n')) s += '\n';
  return crlf ? s.replace(/\n/g, '\r\n') : s;
}

// ---- the address the user pastes back (pure) ----
export function parsePasted(pasted, expectedState) {
  let u;
  try { u = new URL(String(pasted).trim()); } catch { return { error: 'That is not a full web address. Copy the whole address from the browser\'s address bar.' }; }
  const err = u.searchParams.get('error');
  if (err) return { error: `Google said: ${err}. Run the helper again and press Allow.` };
  if (u.searchParams.get('state') !== expectedState) return { error: 'This address belongs to a different sign-in attempt. Run the helper again and use the new link.' };
  const code = u.searchParams.get('code');
  if (!code) return { error: 'The address has no code. Copy the address after Google sent you to localhost.' };
  return { code };
}

export function authUrl(clientId, redirect, state, scope = SCOPE) {
  const p = new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: 'code', scope, access_type: 'offline', prompt: 'consent', state });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p.toString()}`;
}

// Write the env file in place: same owner, same mode, atomic rename. Nothing else is touched.
export function writeEnvAtomic(file, text) {
  const st = fs.statSync(file);
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.tmp`);
  fs.writeFileSync(tmp, text, { mode: st.mode & 0o777 });
  try { fs.chownSync(tmp, st.uid, st.gid); } catch { /* not root: the file is already ours */ }
  fs.chmodSync(tmp, st.mode & 0o777);
  fs.renameSync(tmp, file);
}

async function main() {
  const args = process.argv.slice(2);
  const envFile = args.includes('--env') ? args[args.indexOf('--env') + 1] : (process.env.ENGINE_ENV_FILE || DEFAULT_ENV);
  const redirect = args.includes('--redirect') ? args[args.indexOf('--redirect') + 1] : DEFAULT_REDIRECT;
  if (!envFile || !fs.existsSync(envFile)) { console.error(`Env file not found: ${envFile}`); process.exit(1); }
  const text = fs.readFileSync(envFile, 'utf8');
  const clientId = readEnvValue(text, 'GOOGLE_OAUTH_CLIENT_ID');
  const clientSecret = readEnvValue(text, 'GOOGLE_OAUTH_CLIENT_SECRET');
  if (!clientId || !clientSecret) {
    console.error('GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET must be set in the env file first (you type them there yourself).');
    process.exit(1);
  }
  const state = crypto.randomBytes(16).toString('hex');
  console.log('\n1) In the Google Cloud console the OAuth client (type: Web application) must list this exact redirect address:');
  console.log(`   ${redirect}`);
  console.log('\n2) Open this link in your own browser and sign in as the Search Console account:\n');
  console.log(authUrl(clientId, redirect, state, args.includes('--sitemaps') ? SCOPE_SITEMAPS : SCOPE));
  if (args.includes('--sitemaps')) console.log('\n(--sitemaps: this sign-in also lets the Engine submit sitemaps to Search Console.)');
  console.log('\n3) After you press Allow, the browser goes to a localhost page that will not open. That is expected.');
  console.log('   Copy the FULL address from the address bar and paste it here, then press Enter.\n');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const pasted = await new Promise((r) => rl.question('Address: ', r));
  rl.close();
  const got = parsePasted(pasted, state);
  if (got.error) { console.error(got.error); process.exit(1); }

  const form = new URLSearchParams({ code: got.code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirect, grant_type: 'authorization_code' });
  const tr = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form.toString() });
  const tj = await tr.json().catch(() => ({}));
  if (!tr.ok || !tj.access_token) {
    console.error(`Google refused the code (HTTP ${tr.status}${tj.error ? `, ${tj.error}` : ''}${tj.error_description ? `: ${tj.error_description}` : ''}). Run the helper again.`);
    process.exit(1);
  }
  if (!tj.refresh_token) {
    console.error('Google sent no refresh token. Remove this app at https://myaccount.google.com/permissions and run the helper again.');
    process.exit(1);
  }
  // Check that this account can see the sites before saving (count only; no names are printed).
  const sr = await fetch('https://www.googleapis.com/webmasters/v3/sites', { headers: { Authorization: `Bearer ${tj.access_token}` } });
  const sj = await sr.json().catch(() => ({}));
  const count = Array.isArray(sj.siteEntry) ? sj.siteEntry.length : -1;
  if (!sr.ok) console.error(`Warning: Search Console answered HTTP ${sr.status} (is the Search Console API enabled in the Google Cloud project?). The token is saved anyway.`);
  else console.log(`Search Console shows ${count} site(s) for this account.${count < 150 ? ' (The network has 150 sites: check that all are verified in this account.)' : ''}`);

  writeEnvAtomic(envFile, upsertEnv(fs.readFileSync(envFile, 'utf8'), 'GOOGLE_SEARCH_CONSOLE_REFRESH_TOKEN', tj.refresh_token));
  console.log('\nSaved GOOGLE_SEARCH_CONSOLE_REFRESH_TOKEN in the env file (not shown). Now restart the Engine: systemctl restart aiseo-engine');
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  main().catch((e) => { console.error(`Failed: ${String(e && e.message || e).slice(0, 200)}`); process.exit(1); });
}
