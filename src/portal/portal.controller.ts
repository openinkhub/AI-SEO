import { BadRequestException, Body, Controller, ForbiddenException, Get, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CustomerAccountsService } from './customer-accounts.service';
import { CustomerAuthGuard } from './customer-auth.guard';

// Admin: import / list customer sign-in accounts. The file arrives as one base64 field (Hostinger's edge limits the number of values in a body).
@UseGuards(JwtAuthGuard)
@Controller('api/v1/customer-accounts')
export class CustomerAccountsAdminController {
  constructor(private readonly service: CustomerAccountsService) {}

  private admin(req: any) { if (req.user?.role !== 'admin') throw new ForbiddenException('Only an admin can manage customer logins.'); }

  @Post('import')
  import(@Req() req: any, @Body() body: { data?: string; force?: boolean }) {
    this.admin(req);
    if (!body?.data || typeof body.data !== 'string') throw new BadRequestException('data (the .sql file, base64) is required.');
    if (body.data.length > 6_000_000) throw new BadRequestException('File is too large.');
    return this.service.importSql(Buffer.from(body.data, 'base64').toString('utf8'), !!body.force);
  }

  @Get()
  list(@Req() req: any) { this.admin(req); return this.service.list(); }
}

// Customer panel API (separate token): sign in and read the signed-in customer.
@Controller('api/v1/portal')
export class PortalController {
  constructor(private readonly service: CustomerAccountsService) {}

  @Post('login')
  login(@Req() req: any, @Body() body: { identifier?: string; password?: string }) {
    return this.service.login(String(body?.identifier ?? ''), String(body?.password ?? ''), String(req.ip || ''));
  }

  @UseGuards(CustomerAuthGuard)
  @Get('me')
  me(@Req() req: any) { return this.service.me(req.customerId); }
}
