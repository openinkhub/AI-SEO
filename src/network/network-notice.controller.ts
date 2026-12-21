import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { NetworkReportsService } from './network-reports.service';

// The sites post a short "report ready" notice here (plugin 4.18.21+). No login: a notice carries no content and is not
// trusted; it only queues "fetch this item from that site" for a site on the fixed network list (see NetworkReportsService.addNotice).
@Controller('api/v1/network-notice')
export class NetworkNoticeController {
  constructor(private readonly reports: NetworkReportsService) {}

  @Post()
  @HttpCode(202)
  notice(@Body() body: unknown) { return this.reports.addNotice(body); }
}
