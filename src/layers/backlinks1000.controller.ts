import { Controller, Get, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Backlinks1000Service } from './backlinks1000.service';

// Backlinks 1000 (Layers 35-59), admin side: plan check, plan of the month, blogs of one Layer.
@UseGuards(JwtAuthGuard)
@Controller('api/v1/customers/:customerId/backlinks1000')
export class Backlinks1000Controller {
  constructor(private readonly service: Backlinks1000Service) {}

  @Get() overview(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.overview(id, month); }
  @Post('generate') generate(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.generate(id, month); }
  @Get('layers/:layer') layer(@Param('customerId') id: string, @Param('layer', ParseIntPipe) layer: number, @Query('month') month?: string) { return this.service.layerRows(id, layer, month); }
}
