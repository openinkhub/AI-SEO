import { Body, Controller, Get, Post, StreamableFile, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { EmailMarketingService } from './email-marketing.service';
import { EmailReportService } from './email-report.service';

// Admin only: the five links for email marketing (Business Profile, Guest Post, 2 Admin Published Articles, Editorial Article), each with its SEO audit,
// a saved Google snapshot (one SerpApi search per link, on request) and one branded PDF report.
@UseGuards(JwtAuthGuard)
@Controller('api/v1/email-marketing')
export class EmailMarketingController {
  constructor(private readonly service: EmailMarketingService, private readonly report: EmailReportService) {}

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

  // The same report as one email-safe HTML document (inline styles, tables only).
  @Get('report.html')
  async html() {
    const f = await this.report.buildHtml();
    return new StreamableFile(Buffer.from(f.html, 'utf8'), { type: 'text/html; charset=utf-8', disposition: `attachment; filename="${f.filename}"` });
  }
}
