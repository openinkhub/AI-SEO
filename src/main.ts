// Only Node's own modules are loaded at the top: everything else (Nest, the whole app) is loaded AFTER the port is open, see bootstrap().
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createServer, IncomingMessage, ServerResponse } from 'http';
import { join } from 'path';

async function bootstrap() {
  // The hosting restarts an app that has not called listen() within 3 seconds ("App did not call listen() within 3 seconds" in its log).
  // Loading the code, connecting to the database and syncing the schema takes longer than that, so the port is opened FIRST: until Nest is
  // ready every request gets a short JSON "starting" answer (503 + Retry-After) instead of the hosting killing the process and starting it again and again.
  let handle: (req: IncomingMessage, res: ServerResponse) => void = (_req, res) => {
    res.statusCode = 503;
    res.setHeader('Retry-After', '5');
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ statusCode: 503, starting: true, message: 'The Engine is starting - please try again in a few seconds.' }));
  };
  const server = createServer((req, res) => handle(req, res));
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(Number(process.env.PORT) || 3000, '0.0.0.0', () => resolve()); });
  const { ExpressAdapter } = await import('@nestjs/platform-express');
  const adapter = new ExpressAdapter();
  // Loading the application code itself also takes seconds, so it is done only now, with the port already open.
  const { NestFactory } = await import('@nestjs/core');
  const { ValidationPipe } = await import('@nestjs/common');
  const { AppModule } = await import('./app.module');
  const { counters, rememberError, trackRequest } = await import('./diag');
  // A stray error in a background network call must not take the whole Engine down (the hosting then answers 503 until it restarts).
  process.on('unhandledRejection', (e) => rememberError('unhandledRejection', e));
  process.on('uncaughtException', (e) => rememberError('uncaughtException', e));
  const app = await NestFactory.create<NestExpressApplication>(AppModule, adapter);
  // The WP-plugin copy of Layers 11-AAA..14 posts four 80-row tables at once.
  app.use((_req: any, _res: any, next: () => void) => { counters.requests++; trackRequest(_req, _res); next(); });
  // File uploads (Excel sheet, Word files) run one at a time: parsing a sheet or a Word file takes a lot of memory, and several at once
  // were enough to get the process killed by the hosting. The others wait in line (a few seconds each) and then run.
  let uploading = false; const line: Array<() => void> = [];
  app.use((req: any, res: any, next: () => void) => {
    if (!/multipart\/form-data/i.test(String(req.headers?.['content-type'] || ''))) return next();
    let active = false; let gone = false;
    const release = () => { const w = line.shift(); if (w) w(); else uploading = false; };
    let guard: NodeJS.Timeout | null = null;
    const go = () => { active = true; if (res.destroyed || res.writableEnded) { gone = true; release(); return; } guard = setTimeout(() => leave(), 120000); guard.unref(); next(); };
    const leave = () => {
      if (gone) return; gone = true; if (guard) clearTimeout(guard);
      if (active) release(); else { const i = line.indexOf(go); if (i >= 0) line.splice(i, 1); }
    };
    res.once('close', leave); res.once('finish', leave);
    if (!uploading) { uploading = true; go(); } else line.push(go);
  });
  app.useBodyParser('json', { limit: '3mb' });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  // The onboarding form is also shown inside the WordPress customer portal
  // (iframe, ?embed=1). Only that site - and this app itself - may frame it.
  // Browser security headers on every answer. The onboarding page is the one page that may be framed (by the customer site, see below).
  app.disable('x-powered-by');
  app.use((req: any, res: any, next: () => void) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    if (req.secure || req.headers?.['x-forwarded-proto'] === 'https') res.setHeader('Strict-Transport-Security', 'max-age=15552000');
    if (req.path !== '/onboarding.html') res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    next();
  });
  const portalOrigin = process.env.PORTAL_ORIGIN || 'https://portal.openinkhub.cloud https://openinkhub.cloud';
  app.use((req: any, res: any, next: () => void) => {
    if (req.path === '/onboarding.html') {
      res.setHeader('Content-Security-Policy', `frame-ancestors 'self' ${portalOrigin}`);
    }
    next();
  });
  app.useStaticAssets(join(__dirname, '..', 'public'));
  // Page Image Library uploads — see library-image.entity.ts for the
  // Hostinger ephemeral-disk caveat on this directory.
  app.useStaticAssets(join(process.cwd(), 'uploads'), { prefix: '/uploads' });
  await app.init();
  const express = adapter.getInstance();
  handle = (req, res) => express(req, res);
  // The hosting stops an app that got no request for 300 seconds ("no request in 300 seconds, exit") and starts it again on the next visit,
  // which means a cold start (503 page) for whoever comes first and a stop in the middle of background work. A light call to the Engine's
  // own public address every 3 minutes counts as a request for the hosting. Switch off with KEEP_AWAKE=off.
  if ((process.env.KEEP_AWAKE || '').toLowerCase() !== 'off') {
    const url = `${(process.env.ENGINE_PUBLIC_URL || 'https://engine.openinkhub.cloud').replace(/\/+$/, '')}/api/v1/health`;
    const ping = () => { const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 15000); fetch(url, { signal: ctl.signal }).catch(() => undefined).finally(() => clearTimeout(t)); };
    const timer = setInterval(ping, 3 * 60 * 1000); timer.unref();
  }
}
bootstrap().catch(async (e) => {
  console.error('Engine failed to start:', e);
  try { const d = await import('./diag'); await d.recordFatal('start-failed', e); } catch { /* best effort */ }
  process.exit(1);
});
