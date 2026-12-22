import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';
import { AppModule } from './app.module';
import { counters, rememberError, trackRequest } from './diag';

// A stray error in a background network call must not take the whole Engine down (the hosting then answers 503 until it restarts).
process.on('unhandledRejection', (e) => rememberError('unhandledRejection', e));
process.on('uncaughtException', (e) => rememberError('uncaughtException', e));

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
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
  const portalOrigin = process.env.PORTAL_ORIGIN || 'https://openinkhub.cloud';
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
  await app.listen(process.env.PORT || 3000, '0.0.0.0');
}
bootstrap();
