import { BadRequestException, Body, Controller, Get, Header, NotFoundException, Param, Post, Query, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { EmailMarketingService } from './email-marketing.service';
import { EmailReportService } from './email-report.service';
import { EmailShareService } from './email-share.service';
import { EmailDirectoryService } from './email-directory.service';
import { linksFromPicks, startupTemplate } from './email-template';

// Admin only: the five links for email marketing (Business Profile, Guest Post, 2 Admin Published Articles, Editorial Article), each with its SEO audit,
// a saved Google snapshot (one SerpApi search per link, on request) and one branded PDF report.
@UseGuards(JwtAuthGuard)
@Controller('api/v1/email-marketing')
export class EmailMarketingController {
  constructor(private readonly service: EmailMarketingService, private readonly report: EmailReportService, private readonly share: EmailShareService, private readonly dir: EmailDirectoryService) {}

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

  // Contact directory (Investor / Incubator / Startup): counts and one page of contacts, Excel upload (add / update by email) and Excel download.
  @Get('directory')
  directory(@Query('category') category?: string, @Query('q') q?: string, @Query('page') page?: string) { return this.dir.overview(category, q, Number(page) || 1); }

  @Post('directory/upload')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 4 } }))
  directoryUpload(@UploadedFile() file: Express.Multer.File, @Query('category') category?: string) {
    if (!file?.buffer?.length) throw new BadRequestException('Choose the Excel file (.xlsx).');
    return this.dir.importWorkbook(file.buffer, category);
  }

  @Get('directory/export')
  async directoryExport(@Query('category') category?: string) {
    const f = await this.dir.exportXlsx(category);
    return new StreamableFile(f.buffer, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', disposition: `attachment; filename="${f.filename}"` });
  }

  // Email template for a category (Startup so far): subject, HTML and plain text, with the permanent live report link inserted.
  @Get('template/:category')
  async template(@Param('category') category: string, @Query('base') base?: string) {
    if (String(category).toLowerCase() !== 'startup') throw new BadRequestException('Only the Startup template exists so far.');
    const origin = /^https:\/\/[a-z0-9.\-]+(:\d+)?$/i.test(String(base || '')) ? String(base) : 'https://engine.openinkhub.cloud';
    const reportUrl = origin + (await this.share.get()).path;
    const picks: any[] = (await this.service.urls()).picks || [];
    return startupTemplate({ reportUrl, links: linksFromPicks(picks) });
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

// Public (no login, read only): the address of the current live report, for the "live report" link on openinkhub.io. After a rotate it returns the new link.
@Controller('api/v1/public/live-report')
export class PublicLiveReportController {
  constructor(private readonly share: EmailShareService) {}

  @Get()
  @Header('Cache-Control', 'public, max-age=300')
  @Header('X-Robots-Tag', 'noindex, nofollow')
  @Header('Access-Control-Allow-Origin', 'https://openinkhub.io')
  @Header('Vary', 'Origin')
  async get() {
    const s = await this.share.current();
    if (!s) throw new NotFoundException('No live report link yet');
    return { url: 'https://engine.openinkhub.cloud' + s.path, createdAt: s.createdAt };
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
