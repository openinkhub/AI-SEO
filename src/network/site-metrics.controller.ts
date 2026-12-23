import { Controller, Get, Post, Query, StreamableFile, UploadedFiles, UseGuards, UseInterceptors } from '@nestjs/common';
import { AnyFilesInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SiteMetricsService } from './site-metrics.service';

const UPLOAD = AnyFilesInterceptor({ limits: { fileSize: 4 * 1024 * 1024, files: 2, fields: 3 } });
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// Admin only (Global API Settings > Master sheet): every publishing site with DA / PA / SS and the Layers that use it; monthly update from an Excel sheet.
@UseGuards(JwtAuthGuard)
@Controller('api/v1/site-metrics')
export class SiteMetricsController {
  constructor(private readonly service: SiteMetricsService) {}

  @Get('master') master() { return this.service.master(); }

  @Get('master.xlsx') async masterXlsx() {
    const f = await this.service.masterXlsx();
    return new StreamableFile(f.buffer, { type: XLSX, disposition: `attachment; filename="${f.filename}"` });
  }

  // The month's sheet (No., URLs, DA, PA, SS, TB, QB). ?month=2026-12 (default: this month, India time).
  @Post('import') @UseInterceptors(UPLOAD)
  import(@UploadedFiles() files: Express.Multer.File[], @Query('month') month?: string) { return this.service.importSheet(files || [], month); }
}
