import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { LayerClearService } from './layer-clear.service';

// Admin only. GET = dry run (counts), POST with {"fromMonth":2,"confirm":"DELETE","keep":["audit_runs"]} = permanent deletion. `keep` lists tables to leave alone.
@UseGuards(JwtAuthGuard)
@Controller('api/v1/customers/:customerId/layer-clear')
export class LayerClearController {
  constructor(private readonly service: LayerClearService) {}

  @Get()
  plan(@Param('customerId') customerId: string, @Query('fromMonth') fromMonth: string, @Query('keep') keep?: string) {
    return this.service.plan(customerId, parseInt(fromMonth, 10), keep ? keep.split(',').map((x) => x.trim()).filter(Boolean) : []);
  }

  @Post()
  clear(@Param('customerId') customerId: string, @Body() body: { fromMonth: number; confirm: string; keep?: string[] }) {
    return this.service.clear(customerId, Number(body?.fromMonth), body?.confirm, Array.isArray(body?.keep) ? body.keep.map(String) : []);
  }
}
