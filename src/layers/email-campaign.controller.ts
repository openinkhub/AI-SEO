import { Body, Controller, Get, Header, HttpCode, Param, ParseIntPipe, Post, Query, Req, Res, StreamableFile, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { EmailCampaignService, TEST_MAIL_TO } from './email-campaign.service';

// Admin: campaigns, test mail, start / pause / resume, results.
@UseGuards(JwtAuthGuard)
@Controller('api/v1/email-marketing/campaigns')
export class EmailCampaignController {
  constructor(private readonly svc: EmailCampaignService) {}

  @Get() list() { return this.svc.list(); }

  @Post() create(@Body() b: any) { return this.svc.create(b || {}); }

  // The built-in test address and a one-click test of a category's template (one mail from each mailbox).
  @Get('test-address') testAddress() { return { to: TEST_MAIL_TO }; }
  @Post('test/:category') testCategory(@Param('category') category: string) { return this.svc.testTemplate(category); }

  @Get(':id') detail(@Param('id', ParseIntPipe) id: number, @Query('page') page?: string) { return this.svc.detail(id, Number(page) || 1); }
  @Post(':id/test') test(@Param('id', ParseIntPipe) id: number) { return this.svc.test(id); }
  @Post(':id/start') start(@Param('id', ParseIntPipe) id: number) { return this.svc.start(id); }
  @Post(':id/pause') pause(@Param('id', ParseIntPipe) id: number) { return this.svc.pause(id); }
  @Post(':id/resume') resume(@Param('id', ParseIntPipe) id: number) { return this.svc.resume(id); }

  @Get(':id/export')
  async exportXlsx(@Param('id', ParseIntPipe) id: number) {
    const f = await this.svc.exportXlsx(id);
    return new StreamableFile(f.buffer, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', disposition: `attachment; filename="${f.filename}"` });
  }
}

const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
const pageHtml = (title: string, body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${title}</title><style>body{margin:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f1b2d}.c{max-width:460px;margin:12vh auto;background:#fff;border-radius:10px;padding:32px;box-shadow:0 2px 12px rgba(15,27,45,.08);text-align:center}h1{font-size:20px;margin:0 0 12px}p{color:#475569;line-height:1.55;margin:0 0 18px}button{background:#046bd2;color:#fff;border:0;border-radius:6px;padding:12px 22px;font-size:15px;font-weight:bold;cursor:pointer}</style></head><body><div class="c">${body}</div></body></html>`;
const escHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Public (no login): the address of one mail is the secret token inside it. Opens, clicks and unsubscribes are counted here.
@Controller('api/v1/t')
export class EmailTrackController {
  constructor(private readonly svc: EmailCampaignService) {}

  @Get(':token/o.gif')
  @Header('Content-Type', 'image/gif')
  @Header('Cache-Control', 'no-store, max-age=0')
  async open(@Param('token') token: string, @Req() req: any) {
    try { await this.svc.trackOpen(token, req.headers?.['user-agent']); } catch { /* the picture is always returned */ }
    return new StreamableFile(GIF);
  }

  @Get(':token/c/:idx')
  async click(@Param('token') token: string, @Param('idx') idx: string, @Req() req: any, @Res() res: any) {
    let url: string | null = null;
    try { url = await this.svc.trackClick(token, Number(idx), req.headers?.['user-agent']); } catch { url = null; }
    res.set('Cache-Control', 'no-store');
    res.set('X-Robots-Tag', 'noindex');
    if (url) return res.redirect(302, url);
    return res.redirect(302, 'https://openinkhub.io');
  }

  @Get(':token/u')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  async unsubPage(@Param('token') token: string) {
    const info = await this.svc.unsubInfo(token);
    if (!info) return pageHtml('Unsubscribe', '<h1>Link not found</h1><p>This unsubscribe link is not valid. To stop our emails, write to info@openinkhub.io with the word Unsubscribe.</p>');
    if (info.done) return pageHtml('Unsubscribed', `<h1>You are unsubscribed</h1><p>${escHtml(info.email)} will not receive any more emails from Openink Hub Network.</p>`);
    return pageHtml('Unsubscribe', `<h1>Unsubscribe</h1><p>Stop all emails from Openink Hub Network to <b>${escHtml(info.email)}</b>?</p><form method="post"><button type="submit">Yes, unsubscribe me</button></form>`);
  }

  // Also the one-click target of the List-Unsubscribe header (mail programs post here without showing a page).
  @Post(':token/u')
  @HttpCode(200)
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  async unsubDo(@Param('token') token: string) {
    const ok = await this.svc.unsubscribe(token);
    if (!ok) return pageHtml('Unsubscribe', '<h1>Link not found</h1><p>This unsubscribe link is not valid. To stop our emails, write to info@openinkhub.io with the word Unsubscribe.</p>');
    return pageHtml('Unsubscribed', '<h1>You are unsubscribed</h1><p>You will not receive any more emails from Openink Hub Network. We are sorry to see you go.</p>');
  }
}
