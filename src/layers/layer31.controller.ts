import { Body, Controller, Get, Param, ParseIntPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { WpApiKeyGuard } from '../wp-integration/wp-api-key.guard';
import { Layer31Service } from './layer31.service';

// Layers 31 (Guest Post 10), 32 (Guest Post 20), 33 (Guest Post 40) and 34 (Guest Post 60), admin side: predefined sites, one post each, published through the network article API.
@UseGuards(JwtAuthGuard)
@Controller('api/v1/customers/:customerId/layer31')
export class Layer31Controller {
  constructor(private readonly service: Layer31Service) {}

  @Get() view(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.view(31, id, month); }
  @Post('analyze') analyze(@Param('customerId') id: string, @Body() body: any) { return this.service.analyze(id, body); }
  @Post('publish-all') publishAll(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.publishAll(31, id, month); }
  @Get('posts/:no') one(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.get(31, id, month, no); }
  @Put('posts/:no') save(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.save(31, id, month, no, body); }
  @Post('posts/:no/publish') publish(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.publish(31, id, month, no, !!body?.force); }
  @Post('posts/:no/recheck') recheck(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.recheck(31, id, month, no); }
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
  constructor(private readonly service: Layer31Service) {}

  @Get() view(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.view(32, id, month); }
  @Post('analyze') analyze(@Param('customerId') id: string, @Body() body: any) { return this.service.analyze(id, body); }
  @Post('publish-all') publishAll(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.publishAll(32, id, month); }
  @Get('posts/:no') one(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.get(32, id, month, no); }
  @Put('posts/:no') save(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.save(32, id, month, no, body); }
  @Post('posts/:no/publish') publish(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.publish(32, id, month, no, !!body?.force); }
  @Post('posts/:no/recheck') recheck(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.recheck(32, id, month, no); }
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
  constructor(private readonly service: Layer31Service) {}

  @Get() view(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.view(33, id, month); }
  @Post('analyze') analyze(@Param('customerId') id: string, @Body() body: any) { return this.service.analyze(id, body); }
  @Post('publish-all') publishAll(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.publishAll(33, id, month); }
  @Get('posts/:no') one(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.get(33, id, month, no); }
  @Put('posts/:no') save(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.save(33, id, month, no, body); }
  @Post('posts/:no/publish') publish(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.publish(33, id, month, no, !!body?.force); }
  @Post('posts/:no/recheck') recheck(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.recheck(33, id, month, no); }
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
  constructor(private readonly service: Layer31Service) {}

  @Get() view(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.view(34, id, month); }
  @Post('analyze') analyze(@Param('customerId') id: string, @Body() body: any) { return this.service.analyze(id, body); }
  @Post('publish-all') publishAll(@Param('customerId') id: string, @Query('month') month?: string) { return this.service.publishAll(34, id, month); }
  @Get('posts/:no') one(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.get(34, id, month, no); }
  @Put('posts/:no') save(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.save(34, id, month, no, body); }
  @Post('posts/:no/publish') publish(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Body() body: any, @Query('month') month?: string) { return this.service.publish(34, id, month, no, !!body?.force); }
  @Post('posts/:no/recheck') recheck(@Param('customerId') id: string, @Param('no', ParseIntPipe) no: number, @Query('month') month?: string) { return this.service.recheck(34, id, month, no); }
}

// Customer panel (same x-api-key contract as the other wp-sync Layer endpoints): site, date, published URL and SEO metrics.
@UseGuards(WpApiKeyGuard)
@Controller('api/v1/wp-sync/customers/:wpUserId/layers/34')
export class WpLayer34Controller {
  constructor(private readonly service: Layer31Service) {}

  @Get() get(@Param('wpUserId') wpUserId: string, @Query('month') month?: string) { return this.service.customerView(34, wpUserId, month); }
}

