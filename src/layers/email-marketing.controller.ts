import { Body, Controller, Get, Header, NotFoundException, Param, Post, StreamableFile, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { EmailMarketingService } from './email-marketing.service';
import { EmailReportService } from './email-report.service';
import { EmailShareService } from './email-share.service';

// Admin only: the five links for email marketing (Business Profile, Guest Post, 2 Admin Published Articles, Editorial Article), each with its SEO audit,
// a saved Google snapshot (one SerpApi search per link, on request) and one branded PDF report.
@UseGuards(JwtAuthGuard)
@Controller('api/v1/email-marketing')
export class EmailMarketingController {
  constructor(private readonly service: EmailMarketingService, private readonly report: EmailReportService, private readonly share: EmailShareService) {}

  @Get('urls')
  urls() { return this.service.urls(); }

  // Captures the Google snapshot of the links that have none (or all of them with force:true).
  @Post('snapshots')
  snapshots(@Body() body: { force?: boolean }) { return this.service.capture(!!body?.force); }

  // Runs Google PageSpeed Insights (mobile) for the links that have none (or all of them with force:true).
  @Post('pagespeed')
  pagespeed(@Body() body: { force?: boolean }) { return this.service.capturePagespeed(!!body?.force); }

  // Asks the sites to run the SEO audit again for the five current links only.
  @Post('reaudit')
  reaudit() { return this.service.reaudit(); }

  @Get('report.pdf')
  async pdf() {
    const f = await this.report.build();
    return new StreamableFile(f.buffer, { type: 'application/pdf', disposition: `attachment; filename="${f.filename}"` });
  }

  // The permanent live link of the report (created on first use) and a new link that switches the old one off.
  @Get('share')
  shareLink() { return this.share.get(); }

  @Post('share/rotate')
  shareRotate() { return this.share.rotate(); }

  // The same report as one email-safe HTML document (inline styles, tables only).
  @Get('report.html')
  async html() {
    const f = await this.report.buildHtml();
    return new StreamableFile(Buffer.from(f.html, 'utf8'), { type: 'text/html; charset=utf-8', disposition: `attachment; filename="${f.filename}"` });
  }
}

// Public (no login): the live report page. The long secret in the address is the access; it is built from the current data on every visit and is never indexed.
@Controller('api/v1/email-marketing/live')
export class EmailLiveController {
  constructor(private readonly report: EmailReportService, private readonly share: EmailShareService) {}

  @Get(':token')
  @Header('Cache-Control', 'no-store')
  @Header('X-Robots-Tag', 'noindex, nofollow, noarchive')
  @Header('Referrer-Policy', 'no-referrer')
  async live(@Param('token') token: string) {
    if (!(await this.share.valid(token))) throw new NotFoundException();
    const f = await this.report.buildHtml();
    return new StreamableFile(Buffer.from(f.html, 'utf8'), { type: 'text/html; charset=utf-8', disposition: 'inline' });
  }
}
