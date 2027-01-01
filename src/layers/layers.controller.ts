import { Body, Controller, Get, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { LayersService } from './layers.service';
import { SERVICE_PLANS } from '../portal/service-plans';

@UseGuards(JwtAuthGuard)
@Controller('api/v1')
export class LayersController {
  constructor(private readonly service: LayersService) {}

  // The full definition list (Layer 1..194).
  @Get('layers')
  registry() {
    return this.service.registry();
  }

  // The customer's Layer schedule: ?month=M3 for one month, omitted = all.
  @Get('customers/:customerId/layers')
  list(@Param('customerId') customerId: string, @Query('month') month?: string) {
    return this.service.listForCustomer(customerId, month);
  }

  // Off Page SEO > Backlinks: Business Profile (L30) / Guest Post (one of L31-36) / Backlinks 1000 (L37-42), 750 (L43-47), 500 (L48-51), 250 (L52-55).
  @Get('customers/:customerId/backlink-plan')
  backlinkPlan(@Param('customerId') customerId: string) {
    return this.service.getBacklinkPlan(customerId);
  }

  @Put('customers/:customerId/backlink-plan')
  setBacklinkPlan(@Param('customerId') customerId: string, @Body() body: { plan?: string | null; guestPostLayer?: number | null }) {
    return this.service.setBacklinkPlan(customerId, body);
  }

  // The ten services and their prices (the same list the customer panel offers).
  @Get('service-plans')
  servicePlans() {
    return SERVICE_PLANS.map(({ id, label, price, group, onboarding }) => ({ id, label, price, group, onboarding }));
  }

  @Put('customers/:customerId/service-plan')
  setServicePlan(@Param('customerId') customerId: string, @Body() body: { plan?: string | null }) {
    return this.service.setServicePlan(customerId, body?.plan);
  }

  // Several services per customer: the first is the main one; the Layers of all of them open.
  @Put('customers/:customerId/services')
  setServices(@Param('customerId') customerId: string, @Body() body: { services?: string[] | null }) {
    return this.service.setServices(customerId, body?.services);
  }

  // Layers hidden from this customer's panel.
  @Put('customers/:customerId/hidden-layers')
  setHiddenLayers(@Param('customerId') customerId: string, @Body() body: { layers?: number[] | null }) {
    return this.service.setHiddenLayers(customerId, body?.layers);
  }

  @Post('customers/:customerId/layers/sync')
  async sync(@Param('customerId') customerId: string) {
    const changed = await this.service.syncForCustomer(customerId);
    return { changed };
  }

  @Patch('customers/:customerId/layers/:id')
  setStatus(
    @Param('customerId') customerId: string,
    @Param('id') id: string,
    @Body() body: { status: string },
  ) {
    return this.service.setStatus(customerId, id, body?.status);
  }
}
