import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CustomersService } from './customers.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { OnboardingService } from '../onboarding/onboarding.service';

@UseGuards(JwtAuthGuard)
@Controller('api/v1/customers')
export class CustomersController {
  constructor(
    private readonly service: CustomersService,
    private readonly onboarding: OnboardingService,
  ) {}

  @Post()
  create(@Body() dto: CreateCustomerDto) {
    return this.service.create(dto);
  }

  @Get()
  findAll(@Query('search') search?: string) {
    return this.service.findAll(search);
  }

  // Guest Post customers who must update their registration details (new business fields, new pair counts), and "ask them all".
  @Get('guest-post/update-needed')
  guestUpdateNeeded() { return this.onboarding.guestUpdateList(); }

  @Post('guest-post/request-update')
  guestRequestUpdate() { return this.onboarding.requestGuestUpdates(); }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateCustomerDto) {
    return this.service.update(id, dto);
  }

  // Rule: temporarily block / restore the customer's WordPress login (enforced by the KP21 plugin).
  @Post(':id/login-block')
  loginBlock(@Param('id') id: string, @Body() body: { blocked?: boolean; reason?: string }) {
    return this.service.setLoginBlock(id, body?.blocked === true, body?.reason);
  }

  // Admin "Send onboarding email again" - returns the updated customer so
  // the dashboard can refresh the "Sent <date>" line.
  @Post(':id/onboarding/resend')
  resendOnboarding(@Param('id') id: string) {
    return this.onboarding.resendOnboardingEmail(id);
  }

  // Admin "Mark onboarding complete" (fields filled in the dashboard for the customer): validates, then starts the month cycle like a customer submit.
  @Post(':id/onboarding/complete')
  completeOnboarding(@Param('id') id: string) {
    return this.onboarding.completeByAdmin(id);
  }

  // Returns a small JSON body rather than void/204 - the dashboard's
  // fetch helper always calls res.json() on a non-HTML response, which
  // throws on a truly empty body.
  @Delete(':id')
  async remove(@Param('id') id: string) {
    await this.service.remove(id);
    return { deleted: true, id };
  }
}
