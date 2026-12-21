import { BadRequestException, Body, Controller, Get, Header, Param, Post, Put, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { NetworkKind, NetworkService, Scope } from './network.service';
import { ArticleInput, NetworkOptions } from './network-map';

interface RunBody {
  kind: NetworkKind;
  scope?: Scope;
  // One newline-separated text (or a list): the hosting edge refuses request bodies with more than 10 values.
  sites?: string | string[];
  since?: string;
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


  // ---- Network settings (email / SMS / WhatsApp for the sites; admin only, values never returned) ----
  @Get('settings')
  @Header('Cache-Control', 'no-store')
  settings() { return this.service.settingsView(); }

  @Put('settings')
  saveSettings(@Body() body: { values?: Record<string, unknown>; clear?: string[] }) {
    return this.service.settingsSave(body?.values ?? {}, Array.isArray(body?.clear) ? body.clear.map(String) : []);
  }

  @Post('settings/push')
  pushSettings(@Body() body: { scope?: Scope; sites?: string | string[]; clearOverrides?: boolean; statusOnly?: boolean }) {
    const scope: Scope = body?.scope === 'live' || body?.scope === 'custom' ? body.scope : 'all';
    return this.service.settingsPush(scope, siteList(body?.sites), body?.clearOverrides === true, body?.statusOnly === true);
  }

  @Get('customers/:customerId')
  state(@Param('customerId') customerId: string) { return this.service.state(customerId); }

  // Verified Author details (admin only): one base64 JSON text in `data` ({ values }) - the hosting edge refuses bodies with many values.
  @Put('customers/:customerId/author')
  saveAuthor(@Param('customerId') customerId: string, @Body() body: { data?: string }) {
    let values: Record<string, unknown> | undefined;
    let options: Record<string, unknown> | undefined;
    if (body && typeof body.data === 'string') {
      try { const j = JSON.parse(Buffer.from(body.data, 'base64').toString('utf8')); values = j.values; options = j.options; } catch { throw new BadRequestException('The details could not be read.'); }
    }
    if (!values || typeof values !== 'object' || Array.isArray(values)) throw new BadRequestException('Nothing to save.');
    return this.service.saveAuthor(customerId, values, options && typeof options === 'object' && !Array.isArray(options) ? options : undefined);
  }

  @Post('customers/:customerId/run')
  run(@Param('customerId') customerId: string, @Body() body: RunBody) {
    if (!body || !KINDS.includes(body.kind)) throw new BadRequestException('Unknown call.');
    const scope: Scope = body.scope === 'live' || body.scope === 'custom' || body.scope === 'missing' || body.scope === 'failed' ? body.scope : 'all';
    const o = body.options ?? {};
    const options: NetworkOptions = {
      accountType: o.accountType === 'organization' ? 'organization' : 'publisher',
      checkedOffline: o.checkedOffline === true,
      commsConsent: o.commsConsent === true,
      businessReviewApproved: o.businessReviewApproved === true,
      sendNotification: o.sendNotification === true,
      registeredAt: typeof o.registeredAt === 'string' ? o.registeredAt.trim().slice(0, 10) : '',
    };
    return this.service.start(customerId, body.kind, options, scope, siteList(body.sites), typeof body.since === 'string' && body.since.length < 40 ? body.since : undefined);
  }


  // ---- Articles (key-free, signed as the customer's Verified Author) ----
  @Get('customers/:customerId/articles')
  articles(@Param('customerId') customerId: string) { return this.service.articles(customerId); }

  // The article arrives as one base64 JSON text in `data` (the hosting edge refuses bodies with many values or raw HTML).
  @Post('customers/:customerId/articles')
  publishArticle(@Param('customerId') customerId: string, @Body() body: { data?: string; article?: ArticleInput; scope?: Scope; sites?: string | string[] }) {
    let article: ArticleInput | undefined = body?.article;
    let scope = body?.scope; let sites = body?.sites;
    if (body && typeof body.data === 'string') {
      try {
        const d = JSON.parse(Buffer.from(body.data, 'base64').toString('utf8'));
        article = d.article; scope = d.scope; sites = d.sites;
      } catch { throw new BadRequestException('The article could not be read.'); }
    }
    if (!article || typeof article !== 'object') throw new BadRequestException('Write the article first.');
    const sc: Scope = scope === 'live' ? 'live' : 'custom';
    return this.service.publishArticle(customerId, article, sc, siteList(sites));
  }

  @Post('customers/:customerId/articles/:ref/retry')
  retryArticle(@Param('customerId') customerId: string, @Param('ref') ref: string) { return this.service.retryArticle(customerId, ref); }

  @Post('customers/:customerId/articles/:ref/:action')
  articleAction(@Param('customerId') customerId: string, @Param('ref') ref: string, @Param('action') action: string) {
    return this.service.articleAction(customerId, ref, action);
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
