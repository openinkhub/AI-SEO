import { Controller, Get, Param, Query, StreamableFile, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PublishedUrlsService } from './published-urls.service';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// Layers 30-34, admin side: the published URLs of one Layer as an Excel file.  GET /api/v1/customers/:id/published-urls?layer=31&month=M0
@UseGuards(JwtAuthGuard)
@Controller('api/v1/customers/:customerId')
export class PublishedUrlsController {
  constructor(private readonly service: PublishedUrlsService) {}

  @Get('published-urls')
  async download(@Param('customerId') customerId: string, @Query('layer') layer?: string, @Query('month') month?: string) {
    const f = await this.service.build(customerId, Number(layer), month);
    return new StreamableFile(f.buffer, { type: XLSX, disposition: `attachment; filename="${f.filename}"` });
  }
}
