import { Body, Controller, Get, Param, ParseIntPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { WpApiKeyGuard } from '../wp-integration/wp-api-key.guard';
import { Layer31Service } from './layer31.service';

// Layer 31 - Guest Post 10 (admin side): ten predefined sites, one post each, published through the network article API.
@UseGuards(JwtAuthGuard)
@Controller('api/v1/customers/:customerId/layer31')
export class Layer31Controller {
  constructor(private readonly service: Layer31Service) {}

  @Get() view(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.view(id, month); }
  @Post('analyze') analyze(@Param('customerId') id: string, @Body() body: any) { return this.service.analyze(id, body); }
  @Post('publish-all') publishAll(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.publishAll(id, month); }
  @Get('posts/:no') one(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.get(id, month, no); }
  @Put('posts/:no') save(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.save(id, month, no, body); }
  @Post('posts/:no/publish') publish(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.publish(id, month, no, !!body?.force); }
  @Post('posts/:no/recheck') recheck(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.recheck(id, month, no); }
}

// Customer panel (same x-api-key contract as the other wp-sync Layer endpoints): site, date, published URL and SEO metrics.
@UseGuards(WpApiKeyGuard)
@Controller('api/v1/wp-sync/customers/:wpUserId/layers/31')
export class WpLayer31Controller {
  constructor(private readonly service: Layer31Service) {}

  @Get() get(@Param('wpUserId') wpUserId: string, @Query('month') month?: string) { return this.service.customerView(wpUserId, month); }
}
