import { BadRequestException, Body, Controller, Get, Param, ParseIntPipe, Post, Put, Query, StreamableFile, UploadedFiles, UseGuards, UseInterceptors } from '@nestjs/common';
import { AnyFilesInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { WpApiKeyGuard } from '../wp-integration/wp-api-key.guard';
import { Layer31Service } from './layer31.service';
import { GuestSheetService } from './guest-sheet.service';
import { GuestBulkService } from './guest-bulk.service';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const BULK = AnyFilesInterceptor({ limits: { fileSize: 8 * 1024 * 1024, files: 70, fields: 14 } });
const UPLOAD = AnyFilesInterceptor({ limits: { fileSize: 8 * 1024 * 1024, files: 70, fields: 5 } });

// Layers 31 (Guest Post 10), 32 (Guest Post 20), 33 (Guest Post 30), 34 (Guest Post 50), 35 (Guest Post 5) and 36 (International Guest Post 10), admin side: predefined sites, one post each, published through the network article API.
@UseGuards(JwtAuthGuard)
@Controller('api/v1/customers/:customerId/layer31')
export class Layer31Controller {
  constructor(private readonly service: Layer31Service, private readonly sheet: GuestSheetService, private readonly bulk: GuestBulkService) {}

  // Plan sheet with the customer's seed keywords and website pages filled in; the Admin writes the articles from it.
  @Get('sheet') async download(@Param('customerId') id: string, @Query('month') month?: string) {
    const f = await this.sheet.download(31, id, month);
    return new StreamableFile(f.buffer, { type: XLSX, disposition: `attachment; filename="${f.filename}"` });
  }
  // The finished sheet (.xlsx) together with the Word files (.docx): checks every article and saves it for publishing.
  @Post('import') @UseInterceptors(UPLOAD) upload(@Param('customerId') id: string, @UploadedFiles() files: Express.Multer.File[], @Query('month') month?: string, @Query('live') live?: string) {
    if (!files?.length) throw new BadRequestException('Choose the sheet (.xlsx) and the Word files (.docx).');
    return this.sheet.importFiles(31, id, month, files, live === '1');
  }
  // One Word file for one blog (the Upload button in the blog's row); the sheet must be uploaded first.
  @Post('posts/:no/doc') @UseInterceptors(UPLOAD) uploadDoc(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @UploadedFiles() files: Express.Multer.File[], @Query('month') month?: string, @Query('live') live?: string) {
    if (!files?.length) throw new BadRequestException('Choose the Word file (.docx).');
    return this.sheet.importDoc(31, id, month, no, files[0], live === '1');
  }

  @Get() view(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.view(31, id, month); }
  @Post('analyze') analyze(@Param('customerId') id: string, @Body() body: any) { return this.service.analyze(id, body); }
  @Post('publish-all') publishAll(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.publishAll(31, id, month); }
  @Get('posts/:no') one(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.get(31, id, month, no); }
  @Put('posts/:no') save(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.save(31, id, month, no, body); }
  @Post('posts/:no/publish') publish(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.publish(31, id, month, no, !!body?.force); }
  @Post('posts/:no/recheck') recheck(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.recheck(31, id, month, no); }
  @Post('posts/:no/update-live') updateLive(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.updateLive(31, id, month, no, !!body?.force, !!body?.keepSlug); }
  @Post('posts/:no/check') check(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.check(31, id, month, no); }
  @Post('posts/:no/audit') audit(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.audit(31, id, month, no); }
  @Post('posts/:no/review') review(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.review(31, id, month, no, body); }
  @Post('check-all') checkAll(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.checkAll(31, id, month); }
  // Bulk run in the background: upload (sheet and/or Word files), audit, internal review sign-off, update live posts, publish. Gates are never forced.
  @Post('bulk') @UseInterceptors(BULK) bulkStart(@Param('customerId') id: string, @UploadedFiles() files: Express.Multer.File[], @Body() body: any, @Query('month') month?: string) { return this.bulk.start(31, id, month, files || [], body || {}); }
  @Get('bulk') bulkStatus(@Param('customerId') id: string) { return this.bulk.status(31, id); }
  // Moves every blog that points to one Target Website Page over to another page (article link, Word text, sheet and plan values). Nothing is sent to a guest site.
  @Post('retarget') retarget(@Param('customerId') id: string, @Body() body: any, @Query('month') month?: string) { return this.sheet.retarget(31, id, month, body || {}); }
  @Post('reslug') reslug(@Param('customerId') id: string, @Body() body: any, @Query('month') month?: string) { return this.sheet.reslug(31, id, month, body || {}); }
}

// Customer panel (same x-api-key contract as the other wp-sync Layer endpoints): site, date, published URL and SEO metrics.
@UseGuards(WpApiKeyGuard)
@Controller('api/v1/wp-sync/customers/:wpUserId/layers/31')
export class WpLayer31Controller {
  constructor(private readonly service: Layer31Service) {}

  @Get() get(@Param('wpUserId') wpUserId: string, @Query('month') month?: string) { return this.service.customerView(31, wpUserId, month); }
}

@UseGuards(JwtAuthGuard)
@Controller('api/v1/customers/:customerId/layer32')
export class Layer32Controller {
  constructor(private readonly service: Layer31Service, private readonly sheet: GuestSheetService, private readonly bulk: GuestBulkService) {}

  // Plan sheet with the customer's seed keywords and website pages filled in; the Admin writes the articles from it.
  @Get('sheet') async download(@Param('customerId') id: string, @Query('month') month?: string) {
    const f = await this.sheet.download(32, id, month);
    return new StreamableFile(f.buffer, { type: XLSX, disposition: `attachment; filename="${f.filename}"` });
  }
  // The finished sheet (.xlsx) together with the Word files (.docx): checks every article and saves it for publishing.
  @Post('import') @UseInterceptors(UPLOAD) upload(@Param('customerId') id: string, @UploadedFiles() files: Express.Multer.File[], @Query('month') month?: string, @Query('live') live?: string) {
    if (!files?.length) throw new BadRequestException('Choose the sheet (.xlsx) and the Word files (.docx).');
    return this.sheet.importFiles(32, id, month, files, live === '1');
  }
  // One Word file for one blog (the Upload button in the blog's row); the sheet must be uploaded first.
  @Post('posts/:no/doc') @UseInterceptors(UPLOAD) uploadDoc(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @UploadedFiles() files: Express.Multer.File[], @Query('month') month?: string, @Query('live') live?: string) {
    if (!files?.length) throw new BadRequestException('Choose the Word file (.docx).');
    return this.sheet.importDoc(32, id, month, no, files[0], live === '1');
  }

  @Get() view(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.view(32, id, month); }
  @Post('analyze') analyze(@Param('customerId') id: string, @Body() body: any) { return this.service.analyze(id, body); }
  @Post('publish-all') publishAll(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.publishAll(32, id, month); }
  @Get('posts/:no') one(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.get(32, id, month, no); }
  @Put('posts/:no') save(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.save(32, id, month, no, body); }
  @Post('posts/:no/publish') publish(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.publish(32, id, month, no, !!body?.force); }
  @Post('posts/:no/recheck') recheck(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.recheck(32, id, month, no); }
  @Post('posts/:no/update-live') updateLive(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.updateLive(32, id, month, no, !!body?.force, !!body?.keepSlug); }
  @Post('posts/:no/check') check(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.check(32, id, month, no); }
  @Post('posts/:no/audit') audit(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.audit(32, id, month, no); }
  @Post('posts/:no/review') review(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.review(32, id, month, no, body); }
  @Post('check-all') checkAll(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.checkAll(32, id, month); }
  // Bulk run in the background: upload (sheet and/or Word files), audit, internal review sign-off, update live posts, publish. Gates are never forced.
  @Post('bulk') @UseInterceptors(BULK) bulkStart(@Param('customerId') id: string, @UploadedFiles() files: Express.Multer.File[], @Body() body: any, @Query('month') month?: string) { return this.bulk.start(32, id, month, files || [], body || {}); }
  @Get('bulk') bulkStatus(@Param('customerId') id: string) { return this.bulk.status(32, id); }
  // Moves every blog that points to one Target Website Page over to another page (article link, Word text, sheet and plan values). Nothing is sent to a guest site.
  @Post('retarget') retarget(@Param('customerId') id: string, @Body() body: any, @Query('month') month?: string) { return this.sheet.retarget(32, id, month, body || {}); }
  @Post('reslug') reslug(@Param('customerId') id: string, @Body() body: any, @Query('month') month?: string) { return this.sheet.reslug(32, id, month, body || {}); }
}

// Customer panel (same x-api-key contract as the other wp-sync Layer endpoints): site, date, published URL and SEO metrics.
@UseGuards(WpApiKeyGuard)
@Controller('api/v1/wp-sync/customers/:wpUserId/layers/32')
export class WpLayer32Controller {
  constructor(private readonly service: Layer31Service) {}

  @Get() get(@Param('wpUserId') wpUserId: string, @Query('month') month?: string) { return this.service.customerView(32, wpUserId, month); }
}

@UseGuards(JwtAuthGuard)
@Controller('api/v1/customers/:customerId/layer33')
export class Layer33Controller {
  constructor(private readonly service: Layer31Service, private readonly sheet: GuestSheetService, private readonly bulk: GuestBulkService) {}

  // Plan sheet with the customer's seed keywords and website pages filled in; the Admin writes the articles from it.
  @Get('sheet') async download(@Param('customerId') id: string, @Query('month') month?: string) {
    const f = await this.sheet.download(33, id, month);
    return new StreamableFile(f.buffer, { type: XLSX, disposition: `attachment; filename="${f.filename}"` });
  }
  // The finished sheet (.xlsx) together with the Word files (.docx): checks every article and saves it for publishing.
  @Post('import') @UseInterceptors(UPLOAD) upload(@Param('customerId') id: string, @UploadedFiles() files: Express.Multer.File[], @Query('month') month?: string, @Query('live') live?: string) {
    if (!files?.length) throw new BadRequestException('Choose the sheet (.xlsx) and the Word files (.docx).');
    return this.sheet.importFiles(33, id, month, files, live === '1');
  }
  // One Word file for one blog (the Upload button in the blog's row); the sheet must be uploaded first.
  @Post('posts/:no/doc') @UseInterceptors(UPLOAD) uploadDoc(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @UploadedFiles() files: Express.Multer.File[], @Query('month') month?: string, @Query('live') live?: string) {
    if (!files?.length) throw new BadRequestException('Choose the Word file (.docx).');
    return this.sheet.importDoc(33, id, month, no, files[0], live === '1');
  }

  @Get() view(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.view(33, id, month); }
  @Post('analyze') analyze(@Param('customerId') id: string, @Body() body: any) { return this.service.analyze(id, body); }
  @Post('publish-all') publishAll(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.publishAll(33, id, month); }
  @Get('posts/:no') one(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.get(33, id, month, no); }
  @Put('posts/:no') save(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.save(33, id, month, no, body); }
  @Post('posts/:no/publish') publish(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.publish(33, id, month, no, !!body?.force); }
  @Post('posts/:no/recheck') recheck(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.recheck(33, id, month, no); }
  @Post('posts/:no/update-live') updateLive(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.updateLive(33, id, month, no, !!body?.force, !!body?.keepSlug); }
  @Post('posts/:no/check') check(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.check(33, id, month, no); }
  @Post('posts/:no/audit') audit(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.audit(33, id, month, no); }
  @Post('posts/:no/review') review(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.review(33, id, month, no, body); }
  @Post('check-all') checkAll(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.checkAll(33, id, month); }
  // Bulk run in the background: upload (sheet and/or Word files), audit, internal review sign-off, update live posts, publish. Gates are never forced.
  @Post('bulk') @UseInterceptors(BULK) bulkStart(@Param('customerId') id: string, @UploadedFiles() files: Express.Multer.File[], @Body() body: any, @Query('month') month?: string) { return this.bulk.start(33, id, month, files || [], body || {}); }
  @Get('bulk') bulkStatus(@Param('customerId') id: string) { return this.bulk.status(33, id); }
  // Moves every blog that points to one Target Website Page over to another page (article link, Word text, sheet and plan values). Nothing is sent to a guest site.
  @Post('retarget') retarget(@Param('customerId') id: string, @Body() body: any, @Query('month') month?: string) { return this.sheet.retarget(33, id, month, body || {}); }
  @Post('reslug') reslug(@Param('customerId') id: string, @Body() body: any, @Query('month') month?: string) { return this.sheet.reslug(33, id, month, body || {}); }
}

// Customer panel (same x-api-key contract as the other wp-sync Layer endpoints): site, date, published URL and SEO metrics.
@UseGuards(WpApiKeyGuard)
@Controller('api/v1/wp-sync/customers/:wpUserId/layers/33')
export class WpLayer33Controller {
  constructor(private readonly service: Layer31Service) {}

  @Get() get(@Param('wpUserId') wpUserId: string, @Query('month') month?: string) { return this.service.customerView(33, wpUserId, month); }
}

@UseGuards(JwtAuthGuard)
@Controller('api/v1/customers/:customerId/layer34')
export class Layer34Controller {
  constructor(private readonly service: Layer31Service, private readonly sheet: GuestSheetService, private readonly bulk: GuestBulkService) {}

  // Plan sheet with the customer's seed keywords and website pages filled in; the Admin writes the articles from it.
  @Get('sheet') async download(@Param('customerId') id: string, @Query('month') month?: string) {
    const f = await this.sheet.download(34, id, month);
    return new StreamableFile(f.buffer, { type: XLSX, disposition: `attachment; filename="${f.filename}"` });
  }
  // The finished sheet (.xlsx) together with the Word files (.docx): checks every article and saves it for publishing.
  @Post('import') @UseInterceptors(UPLOAD) upload(@Param('customerId') id: string, @UploadedFiles() files: Express.Multer.File[], @Query('month') month?: string, @Query('live') live?: string) {
    if (!files?.length) throw new BadRequestException('Choose the sheet (.xlsx) and the Word files (.docx).');
    return this.sheet.importFiles(34, id, month, files, live === '1');
  }
  // One Word file for one blog (the Upload button in the blog's row); the sheet must be uploaded first.
  @Post('posts/:no/doc') @UseInterceptors(UPLOAD) uploadDoc(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @UploadedFiles() files: Express.Multer.File[], @Query('month') month?: string, @Query('live') live?: string) {
    if (!files?.length) throw new BadRequestException('Choose the Word file (.docx).');
    return this.sheet.importDoc(34, id, month, no, files[0], live === '1');
  }

  @Get() view(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.view(34, id, month); }
  @Post('analyze') analyze(@Param('customerId') id: string, @Body() body: any) { return this.service.analyze(id, body); }
  @Post('publish-all') publishAll(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.publishAll(34, id, month); }
  @Get('posts/:no') one(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.get(34, id, month, no); }
  @Put('posts/:no') save(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.save(34, id, month, no, body); }
  @Post('posts/:no/publish') publish(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.publish(34, id, month, no, !!body?.force); }
  @Post('posts/:no/recheck') recheck(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.recheck(34, id, month, no); }
  @Post('posts/:no/update-live') updateLive(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.updateLive(34, id, month, no, !!body?.force, !!body?.keepSlug); }
  @Post('posts/:no/check') check(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.check(34, id, month, no); }
  @Post('posts/:no/audit') audit(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.audit(34, id, month, no); }
  @Post('posts/:no/review') review(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.review(34, id, month, no, body); }
  @Post('check-all') checkAll(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.checkAll(34, id, month); }
  // Bulk run in the background: upload (sheet and/or Word files), audit, internal review sign-off, update live posts, publish. Gates are never forced.
  @Post('bulk') @UseInterceptors(BULK) bulkStart(@Param('customerId') id: string, @UploadedFiles() files: Express.Multer.File[], @Body() body: any, @Query('month') month?: string) { return this.bulk.start(34, id, month, files || [], body || {}); }
  @Get('bulk') bulkStatus(@Param('customerId') id: string) { return this.bulk.status(34, id); }
  // Moves every blog that points to one Target Website Page over to another page (article link, Word text, sheet and plan values). Nothing is sent to a guest site.
  @Post('retarget') retarget(@Param('customerId') id: string, @Body() body: any, @Query('month') month?: string) { return this.sheet.retarget(34, id, month, body || {}); }
  @Post('reslug') reslug(@Param('customerId') id: string, @Body() body: any, @Query('month') month?: string) { return this.sheet.reslug(34, id, month, body || {}); }
}

// Customer panel (same x-api-key contract as the other wp-sync Layer endpoints): site, date, published URL and SEO metrics.
@UseGuards(WpApiKeyGuard)
@Controller('api/v1/wp-sync/customers/:wpUserId/layers/34')
export class WpLayer34Controller {
  constructor(private readonly service: Layer31Service) {}

  @Get() get(@Param('wpUserId') wpUserId: string, @Query('month') month?: string) { return this.service.customerView(34, wpUserId, month); }
}


@UseGuards(JwtAuthGuard)
@Controller('api/v1/customers/:customerId/layer35')
export class Layer35Controller {
  constructor(private readonly service: Layer31Service, private readonly sheet: GuestSheetService, private readonly bulk: GuestBulkService) {}

  // Plan sheet with the customer's seed keywords and website pages filled in; the Admin writes the articles from it.
  @Get('sheet') async download(@Param('customerId') id: string, @Query('month') month?: string) {
    const f = await this.sheet.download(35, id, month);
    return new StreamableFile(f.buffer, { type: XLSX, disposition: `attachment; filename="${f.filename}"` });
  }
  // The finished sheet (.xlsx) together with the Word files (.docx): checks every article and saves it for publishing.
  @Post('import') @UseInterceptors(UPLOAD) upload(@Param('customerId') id: string, @UploadedFiles() files: Express.Multer.File[], @Query('month') month?: string, @Query('live') live?: string) {
    if (!files?.length) throw new BadRequestException('Choose the sheet (.xlsx) and the Word files (.docx).');
    return this.sheet.importFiles(35, id, month, files, live === '1');
  }
  // One Word file for one blog (the Upload button in the blog's row); the sheet must be uploaded first.
  @Post('posts/:no/doc') @UseInterceptors(UPLOAD) uploadDoc(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @UploadedFiles() files: Express.Multer.File[], @Query('month') month?: string, @Query('live') live?: string) {
    if (!files?.length) throw new BadRequestException('Choose the Word file (.docx).');
    return this.sheet.importDoc(35, id, month, no, files[0], live === '1');
  }

  @Get() view(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.view(35, id, month); }
  @Post('analyze') analyze(@Param('customerId') id: string, @Body() body: any) { return this.service.analyze(id, body); }
  @Post('publish-all') publishAll(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.publishAll(35, id, month); }
  @Get('posts/:no') one(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.get(35, id, month, no); }
  @Put('posts/:no') save(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.save(35, id, month, no, body); }
  @Post('posts/:no/publish') publish(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.publish(35, id, month, no, !!body?.force); }
  @Post('posts/:no/recheck') recheck(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.recheck(35, id, month, no); }
  @Post('posts/:no/update-live') updateLive(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.updateLive(35, id, month, no, !!body?.force, !!body?.keepSlug); }
  @Post('posts/:no/check') check(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.check(35, id, month, no); }
  @Post('posts/:no/audit') audit(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.audit(35, id, month, no); }
  @Post('posts/:no/review') review(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.review(35, id, month, no, body); }
  @Post('check-all') checkAll(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.checkAll(35, id, month); }
  // Bulk run in the background: upload (sheet and/or Word files), audit, internal review sign-off, update live posts, publish. Gates are never forced.
  @Post('bulk') @UseInterceptors(BULK) bulkStart(@Param('customerId') id: string, @UploadedFiles() files: Express.Multer.File[], @Body() body: any, @Query('month') month?: string) { return this.bulk.start(35, id, month, files || [], body || {}); }
  @Get('bulk') bulkStatus(@Param('customerId') id: string) { return this.bulk.status(35, id); }
  // Moves every blog that points to one Target Website Page over to another page (article link, Word text, sheet and plan values). Nothing is sent to a guest site.
  @Post('retarget') retarget(@Param('customerId') id: string, @Body() body: any, @Query('month') month?: string) { return this.sheet.retarget(35, id, month, body || {}); }
  @Post('reslug') reslug(@Param('customerId') id: string, @Body() body: any, @Query('month') month?: string) { return this.sheet.reslug(35, id, month, body || {}); }
}

// Customer panel (same x-api-key contract as the other wp-sync Layer endpoints): site, date, published URL and SEO metrics.
@UseGuards(WpApiKeyGuard)
@Controller('api/v1/wp-sync/customers/:wpUserId/layers/35')
export class WpLayer35Controller {
  constructor(private readonly service: Layer31Service) {}

  @Get() get(@Param('wpUserId') wpUserId: string, @Query('month') month?: string) { return this.service.customerView(35, wpUserId, month); }
}

@UseGuards(JwtAuthGuard)
@Controller('api/v1/customers/:customerId/layer36')
export class Layer36Controller {
  constructor(private readonly service: Layer31Service, private readonly sheet: GuestSheetService, private readonly bulk: GuestBulkService) {}

  // Plan sheet with the customer's seed keywords and website pages filled in; the Admin writes the articles from it.
  @Get('sheet') async download(@Param('customerId') id: string, @Query('month') month?: string) {
    const f = await this.sheet.download(36, id, month);
    return new StreamableFile(f.buffer, { type: XLSX, disposition: `attachment; filename="${f.filename}"` });
  }
  // The finished sheet (.xlsx) together with the Word files (.docx): checks every article and saves it for publishing.
  @Post('import') @UseInterceptors(UPLOAD) upload(@Param('customerId') id: string, @UploadedFiles() files: Express.Multer.File[], @Query('month') month?: string, @Query('live') live?: string) {
    if (!files?.length) throw new BadRequestException('Choose the sheet (.xlsx) and the Word files (.docx).');
    return this.sheet.importFiles(36, id, month, files, live === '1');
  }
  // One Word file for one blog (the Upload button in the blog's row); the sheet must be uploaded first.
  @Post('posts/:no/doc') @UseInterceptors(UPLOAD) uploadDoc(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @UploadedFiles() files: Express.Multer.File[], @Query('month') month?: string, @Query('live') live?: string) {
    if (!files?.length) throw new BadRequestException('Choose the Word file (.docx).');
    return this.sheet.importDoc(36, id, month, no, files[0], live === '1');
  }

  @Get() view(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.view(36, id, month); }
  @Post('analyze') analyze(@Param('customerId') id: string, @Body() body: any) { return this.service.analyze(id, body); }
  @Post('publish-all') publishAll(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.publishAll(36, id, month); }
  @Get('posts/:no') one(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.get(36, id, month, no); }
  @Put('posts/:no') save(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.save(36, id, month, no, body); }
  @Post('posts/:no/publish') publish(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.publish(36, id, month, no, !!body?.force); }
  @Post('posts/:no/recheck') recheck(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.recheck(36, id, month, no); }
  @Post('posts/:no/update-live') updateLive(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.updateLive(36, id, month, no, !!body?.force, !!body?.keepSlug); }
  @Post('posts/:no/check') check(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.check(36, id, month, no); }
  @Post('posts/:no/audit') audit(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.audit(36, id, month, no); }
  @Post('posts/:no/review') review(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.review(36, id, month, no, body); }
  @Post('check-all') checkAll(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.checkAll(36, id, month); }
  // Bulk run in the background: upload (sheet and/or Word files), audit, internal review sign-off, update live posts, publish. Gates are never forced.
  @Post('bulk') @UseInterceptors(BULK) bulkStart(@Param('customerId') id: string, @UploadedFiles() files: Express.Multer.File[], @Body() body: any, @Query('month') month?: string) { return this.bulk.start(36, id, month, files || [], body || {}); }
  @Get('bulk') bulkStatus(@Param('customerId') id: string) { return this.bulk.status(36, id); }
  // Moves every blog that points to one Target Website Page over to another page (article link, Word text, sheet and plan values). Nothing is sent to a guest site.
  @Post('retarget') retarget(@Param('customerId') id: string, @Body() body: any, @Query('month') month?: string) { return this.sheet.retarget(36, id, month, body || {}); }
  @Post('reslug') reslug(@Param('customerId') id: string, @Body() body: any, @Query('month') month?: string) { return this.sheet.reslug(36, id, month, body || {}); }
}

// Customer panel (same x-api-key contract as the other wp-sync Layer endpoints): site, date, published URL and SEO metrics.
@UseGuards(WpApiKeyGuard)
@Controller('api/v1/wp-sync/customers/:wpUserId/layers/36')
export class WpLayer36Controller {
  constructor(private readonly service: Layer31Service) {}

  @Get() get(@Param('wpUserId') wpUserId: string, @Query('month') month?: string) { return this.service.customerView(36, wpUserId, month); }
}
