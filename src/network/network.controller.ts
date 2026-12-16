import { BadRequestException, Body, Controller, Get, Header, Param, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { NetworkKind, NetworkService, Scope } from './network.service';
import { NetworkOptions } from './network-map';

interface RunBody {
  kind: NetworkKind;
  scope?: Scope;
  // One newline-separated text (or a list): the hosting edge refuses request bodies with more than 10 values.
  sites?: string | string[];
  options?: NetworkOptions;
}

const siteList = (v: unknown): string[] | undefined =>
  (Array.isArray(v) ? v.map(String) : typeof v === 'string' ? v.split(/[\n,\s]+/) : undefined)?.map((x) => x.trim()).filter(Boolean).slice(0, 200);

const KINDS: NetworkKind[] = ['account', 'author', 'profile', 'profile-remove', 'keys'];

@UseGuards(JwtAuthGuard)
@Controller('api/v1/network')
export class NetworkController {
  constructor(private readonly service: NetworkService) {}

  @Get('config')
  config() { return this.service.config(); }

  // Signed health check of every site (plugin version, SMS / SMTP set up).
  @Post('ping')
  ping(@Body() body: { scope?: Scope; sites?: string | string[] }) {
    return this.service.start('', 'ping', {}, body?.scope ?? 'all', siteList(body?.sites));
  }

  @Get('customers/:customerId')
  state(@Param('customerId') customerId: string) { return this.service.state(customerId); }

  @Post('customers/:customerId/run')
  run(@Param('customerId') customerId: string, @Body() body: RunBody) {
    if (!body || !KINDS.includes(body.kind)) throw new BadRequestException('Unknown call.');
    const scope: Scope = body.scope === 'live' || body.scope === 'custom' ? body.scope : 'all';
    const o = body.options ?? {};
    const options: NetworkOptions = {
      accountType: o.accountType === 'organization' ? 'organization' : 'publisher',
      checkedOffline: o.checkedOffline === true,
      commsConsent: o.commsConsent === true,
      businessReviewApproved: o.businessReviewApproved === true,
      sendNotification: o.sendNotification === true,
    };
    return this.service.start(customerId, body.kind, options, scope, siteList(body.sites));
  }

  // Publishing keys of this customer, decrypted for the admin (never cached).
  @Get('customers/:customerId/keys')
  @Header('Cache-Control', 'no-store')
  keys(@Param('customerId') customerId: string) { return this.service.keys(customerId); }

  // One test draft to one site with that site's saved key (always a draft).
  @Post('customers/:customerId/publish-test')
  publishTest(@Param('customerId') customerId: string, @Body() body: { site: string; title?: string; content?: string }) {
    if (!body || !body.site) throw new BadRequestException('Choose a site.');
    return this.service.publish(customerId, String(body.site), {
      title: String(body.title || 'Openink Engine test draft').slice(0, 200),
      content: String(body.content || '<p>Test draft sent from the Openink Engine. Safe to delete.</p>').slice(0, 20000),
      status: 'draft',
    });
  }
}
