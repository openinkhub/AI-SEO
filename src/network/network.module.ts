import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CustomersModule } from '../customers/customers.module';
import { NetworkController } from './network.controller';
import { NetworkArticle, NetworkArticleDoc } from './network-article.entity';
import { NetworkResult } from './network-result.entity';
import { NetworkCall } from './network-call.entity';
import { CallLimitService } from './call-limit.service';
import { NetworkJob } from './network-job.entity';
import { NetworkSettings } from './network-settings.entity';
import { NetworkService } from './network.service';
import { NetworkReportsService } from './network-reports.service';
import { NetworkReport, NetworkReportNotice, NetworkReportSync } from './network-report.entity';
import { NetworkNoticeController } from './network-notice.controller';
import { SiteMetricRow } from './site-metric.entity';
import { SiteMetricsService } from './site-metrics.service';
import { SiteMetricsController } from './site-metrics.controller';
import { IndexStatus, IndexStatusRun, SitemapState } from './index-status.entity';
import { IndexStatusService } from './index-status.service';
import { WebsitePublishModule } from '../website-publish/website-publish.module';

@Module({
  imports: [TypeOrmModule.forFeature([NetworkResult, NetworkCall, NetworkJob, NetworkArticle, NetworkArticleDoc, NetworkSettings, NetworkReport, NetworkReportNotice, NetworkReportSync, SiteMetricRow, IndexStatus, IndexStatusRun, SitemapState]), forwardRef(() => CustomersModule), WebsitePublishModule],
  providers: [NetworkService, NetworkReportsService, CallLimitService, SiteMetricsService, IndexStatusService],
  controllers: [NetworkController, NetworkNoticeController, SiteMetricsController],
  exports: [NetworkService, NetworkReportsService, CallLimitService, SiteMetricsService, IndexStatusService],
})
export class NetworkModule {}
