import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CustomersModule } from '../customers/customers.module';
import { NetworkController } from './network.controller';
import { NetworkArticle, NetworkArticleDoc } from './network-article.entity';
import { NetworkResult } from './network-result.entity';
import { NetworkJob } from './network-job.entity';
import { NetworkSettings } from './network-settings.entity';
import { NetworkService } from './network.service';
import { NetworkReportsService } from './network-reports.service';
import { NetworkReport, NetworkReportNotice, NetworkReportSync } from './network-report.entity';
import { NetworkNoticeController } from './network-notice.controller';

@Module({
  imports: [TypeOrmModule.forFeature([NetworkResult, NetworkJob, NetworkArticle, NetworkArticleDoc, NetworkSettings, NetworkReport, NetworkReportNotice, NetworkReportSync]), forwardRef(() => CustomersModule)],
  providers: [NetworkService, NetworkReportsService],
  controllers: [NetworkController, NetworkNoticeController],
  exports: [NetworkService, NetworkReportsService],
})
export class NetworkModule {}
