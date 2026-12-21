import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { WpApiKeyGuard } from '../wp-integration/wp-api-key.guard';
import { Layer30Service } from './layer30.service';

// Layer 30 - Business Profile Link (admin side).
@UseGuards(JwtAuthGuard)
@Controller('api/v1/customers/:customerId')
export class Layer30Controller {
  constructor(private readonly service: Layer30Service) {}

  @Get('layer30')
  view(@Param('customerId') customerId: string, @Query('month') month?: string) {
    return this.service.view(customerId, month);
  }

  // Live-page checklist (dofollow, indexing, SEO, AEO, GEO) for every Business Profile link; runs in the background.
  @Post('layer30/check')
  check(@Param('customerId') customerId: string) {
    return this.service.startChecks(customerId);
  }

  // Google index confirmation by search (SerpApi, one search per link): on request only.
  @Post('layer30/google')
  google(@Param('customerId') customerId: string, @Body() body: { limit?: number }) {
    return this.service.startGoogle(customerId, body && Number(body.limit) > 0 ? Number(body.limit) : undefined);
  }
}

// Same x-api-key contract as the other wp-sync Layer endpoints: complete=false (no html) until the Layer is finished.
@UseGuards(WpApiKeyGuard)
@Controller('api/v1/wp-sync/customers/:wpUserId/layers/30')
export class WpLayer30Controller {
  constructor(private readonly service: Layer30Service) {}

  @Get()
  get(@Param('wpUserId') wpUserId: string, @Query('month') month?: string) {
    return this.service.customerView(wpUserId, month);
  }
}
