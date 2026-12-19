import { Body, Controller, Get, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { LayerImportService } from './layer-import.service';

// Admin only (Admin panel login): copy a Layer 4-14 from an earlier month into this month.
@UseGuards(JwtAuthGuard)
@Controller('api/v1/customers/:customerId/layer-import')
export class LayerImportController {
  constructor(private readonly service: LayerImportService) {}

  @Get(':layerNo')
  counts(@Param('customerId') customerId: string, @Param('layerNo', ParseIntPipe) layerNo: number) {
    return this.service.counts(customerId, layerNo);
  }

  @Post(':layerNo')
  run(@Param('customerId') customerId: string, @Param('layerNo', ParseIntPipe) layerNo: number, @Body() body: { fromMonth: string; toMonth: string }) {
    return this.service.importFromMonth(customerId, layerNo, body?.fromMonth, body?.toMonth);
  }
}
